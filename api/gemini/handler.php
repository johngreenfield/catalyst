<?php
/**
 * Central API Handler for all Gemini-based tools.
 *
 * This script acts as a single entry point for various AI-powered features.
 * It receives a tool identifier and user text, constructs the appropriate
 * server-side prompt, communicates with the Google Gemini API, and returns
 * a structured JSON response. This centralized approach improves security,
 * maintainability, and consistency in error handling.
 */

// Set security headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

// Set the response content type to JSON for API-like behavior.
header('Content-Type: application/json; charset=utf-8');

// Enforce POST-only requests.
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed. Use POST.']);
    exit;
}

// Include the centralized Gemini API helper functions.
include_once 'gemini_helper.php';
// Use @include_once to prevent fatal errors if config.php doesn't exist.
// This file should define constants: GEMINI_API_URL and GEMINI_API_KEY.
@include_once 'config.php';

// --- Determine API Key ---
$apiKey = null;
$isUserApiKey = false;
$headers = function_exists('getallheaders') ? getallheaders() : [];
$authHeader = $headers['Authorization']
    ?? $headers['authorization']
    ?? $_SERVER['HTTP_AUTHORIZATION']
    ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
    ?? null;

// 1. Check for user-provided key in Authorization header
if (is_string($authHeader) && preg_match('/^Bearer\s+(\S+)$/i', trim($authHeader), $matches)) {
    $apiKey = $matches[1];
    $isUserApiKey = true;
}
// 2. Fallback to the key from config.php if it's defined
else if (defined('GEMINI_API_KEY') && !empty(GEMINI_API_KEY)) {
    $apiKey = GEMINI_API_KEY;
} else {
    error_log("Catalyst API: No API key was found or configured.");
}

try {
    // --- Input Validation ---
    if (empty($apiKey)) {
        if (!defined('GEMINI_API_KEY')) {
            error_log("Catalyst API: GEMINI_API_KEY constant not defined in config.php");
        }
        throw new Exception('API key is not configured. Please provide one in the settings or configure a fallback key on the server.', 401);
    }

    $rawInput = file_get_contents('php://input');
    $input = json_decode($rawInput, true);

    if (json_last_error() !== JSON_ERROR_NONE || !is_array($input)) {
        throw new Exception('The provided request is not valid JSON.', 400);
    }

    $tool = is_string($input['tool'] ?? null) ? trim($input['tool']) : '';
    $rawText = $input['text'] ?? '';

    if (!is_string($rawText) || !mb_check_encoding($rawText, 'UTF-8')) {
        throw new Exception('Input text must be valid UTF-8.', 400);
    }

    // Strip only dangerous ASCII control chars; preserve tabs, newlines, and valid UTF-8 characters.
    $text = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $rawText));

    if (empty($tool) || $text === '') {
        throw new Exception('Required parameters "tool" or "text" are missing.', 400);
    }

    if (mb_strlen($text, 'UTF-8') > 2000) {
        throw new Exception('Prompt is too long. Please limit your input to 2000 characters.', 400);
    }

    // --- Strict Model Validation, Migration & Fallback-Key Lockdown ---
    $default_model = 'gemini-3.5-flash-lite';
    $allowed_models = [
        'gemini-3.5-flash-lite',
        'gemini-3.8-flash',
        'gemini-4-hydrogen',
    ];
    $model_migration_map = [
        'gemini-2.5-flash-lite' => 'gemini-3.5-flash-lite',
        'gemini-2.5-flash' => 'gemini-3.8-flash',
        'gemini-2.5-pro' => 'gemini-4-hydrogen',
    ];

    $requested_model = is_string($input['model'] ?? null) ? trim($input['model']) : '';
    if (isset($model_migration_map[$requested_model])) {
        $requested_model = $model_migration_map[$requested_model];
    }

    // Lock requests using the server fallback key strictly to gemini-3.5-flash-lite.
    if (!$isUserApiKey) {
        $model = $default_model;
    } else {
        $model = in_array($requested_model, $allowed_models, true) ? $requested_model : $default_model;
    }

    // Validate 'language' against an allowlist
    $allowed_languages = ['en-GB', 'en-US'];
    $language = in_array($input['language'] ?? '', $allowed_languages, true) ? $input['language'] : 'en-GB';
    $languageName = ($language === 'en-US') ? 'US English' : 'British English';

    // --- Get Optional, Tool-Specific Parameters ---
    $spoons = max(1, min(3, (int)($input['spoons'] ?? 3))); // Clamp to 1..3
    $formality = $input['formality'] ?? 'more formal';
    $allowedFormalities = ['more formal', 'more casual', 'like a pirate'];
    if (!in_array($formality, $allowedFormalities, true)) {
        $formality = 'more formal'; // Default to a safe value if invalid input is provided
    }

    // --- Prompt Construction ---
    $promptBuilders = [
        'general_assistant' => fn() => "You are a general assistant who specialises in helping neurodivergent people achieve their goals. Answer the following question in {$languageName}: \"{$text}\"",
        'task_breakdown' => fn() => "Given a user with {$spoons}/3 spoons of energy, break down the following task into small, manageable steps, with estimated times (adjust estimates based on the user's energy level). Provide the response in {$languageName}: \"{$text}\"",
        'brain_dump_organizer' => fn() => "Organize the following unstructured 'brain dump' text. Parse the text to identify tasks, ideas, appointments, and other notes. Structure the output into clear, categorized lists using Markdown. Include time estimates for tasks (if discernible from the context).


Possible categories include:
- ## To-Do List (for actionable items)
- ## Ideas (for future thoughts)
- ## Appointments & Events (for scheduled items)
 - ## Notes & Reminders (for general info)\n
Prioritize the To-Do list. Do not include empty categories. The user's text is in {$languageName}: \"{$text}\"",
        'tone_analysis' => fn() => "Analyze the tone of the following text and suggest how it might be perceived. Offer helpful suggestions. Provide the analysis in {$languageName}: \"{$text}\"",
        'formalizer' => fn() => "Rephrase the following text to be {$formality}. The rephrased text should be in {$languageName}: \"{$text}\"",
        'meal_muse' => fn() => "Considering the user has {$spoons}/3 spoons of energy, suggest a simple and easy-to-prepare recipe using these ingredients (prioritize recipes requiring less effort). Provide the recipe in {$languageName}: \"{$text}\"",
        'deep_dive' => fn() => "You are a research assistant. Provide a comprehensive 'deep dive' into the following topic. The response should be well-structured with clear headings, detailed, and easy to understand for a newcomer. Provide sources where necessary. Use Markdown for formatting. The user's topic is in {$languageName}: \"{$text}\"",
        'decision_helper' => fn() => "Act as a decision-making assistant. Analyze the following decision that the user needs to make. Provide a balanced view with a 'Pros' list, a 'Cons' list, and a 'General Advice' section to help them think through the options. The user's decision is in {$languageName}: \"{$text}\"",
        'time_estimator' => function () use ($spoons, $languageName, $text) {
            $spoonFactor = max(1, 4 - $spoons); // Ensure at least a factor of 1
            return "You are a time estimator. Provide an estimated time in minutes for the following task, considering the user may have limited energy (spoons). Multiply your initial estimate by a spoon factor of {$spoonFactor}. The task is in {$languageName}: \"{$text}\"";
        },
        'routine_builder' => fn() => "You are a routine builder. Create a step-by-step routine for the following goal, considering the user has {$spoons}/3 spoons of energy. The routine should be logical, easy to follow, and broken into clear steps with timings. The user's goal is in {$languageName}: \"{$text}\"",
        'social_script_helper' => fn() => "You are a social interaction assistant. Generate a simple script with talking points for the following social situation. The user has {$spoons}/3 spoons of energy, so adjust the complexity and length of the script accordingly (fewer spoons = simpler, more direct script). Provide the script in {$languageName}: \"{$text}\""
    ];

    if (!isset($promptBuilders[$tool])) {
        throw new Exception("Invalid tool '{$tool}' specified.", 400);
    }

    $prompt = $promptBuilders[$tool]();

    // System instruction sent via native top-level systemInstruction field.
    $systemInstruction = <<<EOT
You are Catalyst, a friendly, encouraging, and non-judgmental AI assistant. Your primary goal is to help users, especially those with executive function challenges, by making tasks and information more manageable.

Rules:
- Always be direct and get straight to the point.
- Use Markdown formatting (like lists, bold text, and italics) to make your responses clear and easy to read.
- NEVER mention the language you are writing in (e.g., "British English") unless the user's prompt explicitly asks about language.
EOT;

    // Attach thinkingLevel only for models confirmed to support thinkingConfig.thinkingLevel.
    // Omit for gemini-3.5-flash-lite so it uses its native fast default.
    $thinkingLevel = null;
    $deepTools = ['deep_dive', 'decision_helper'];
    if ($model === 'gemini-3.8-flash') {
        $thinkingLevel = in_array($tool, $deepTools, true) ? 'MEDIUM' : 'LOW';
    } elseif ($model === 'gemini-4-hydrogen') {
        $thinkingLevel = in_array($tool, $deepTools, true) ? 'HIGH' : 'LOW';
    }

    // --- API Call and Response ---
    $responseData = callGeminiApi($prompt, $apiKey, $model, $systemInstruction, $thinkingLevel);

    // Check for prompt-level safety blocks before extracting candidate text.
    $blockReason = $responseData['promptFeedback']['blockReason'] ?? null;
    if (!empty($blockReason)) {
        throw new GeminiApiException(
            'Your request was blocked by the model safety filter.',
            422,
            ['blockReason' => $blockReason]
        );
    }

    $candidate = $responseData['candidates'][0] ?? null;
    $parts = is_array($candidate['content']['parts'] ?? null) ? $candidate['content']['parts'] : [];
    $textSegments = [];
    foreach ($parts as $part) {
        if (!is_array($part) || !empty($part['thought'])) {
            continue;
        }
        if (isset($part['text']) && is_string($part['text'])) {
            $textSegments[] = $part['text'];
        }
    }

    $generatedText = trim(implode('', $textSegments));

    if ($generatedText === '') {
        $finishReason = $candidate['finishReason'] ?? null;
        if (in_array($finishReason, ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII'], true)) {
            throw new GeminiApiException(
                'The model could not generate a response due to safety or content policies.',
                422,
                ['finishReason' => $finishReason]
            );
        }
        $generatedText = 'Could not extract a valid response from the API result.';
    }

    echo json_encode(['result' => $generatedText]);

} catch (GeminiApiException $e) {
    $statusCode = (int)$e->getCode();
    if ($statusCode < 400 || $statusCode > 599) {
        $statusCode = 502;
    }
    http_response_code($statusCode);
    echo json_encode(['error' => $e->getMessage(), 'details' => $e->getDetails()]);
} catch (Throwable $e) {
    error_log("Catalyst Unhandled Error: " . $e->getMessage());
    $httpCode = is_int($e->getCode()) && $e->getCode() >= 400 && $e->getCode() <= 599 ? $e->getCode() : 500;
    http_response_code($httpCode);
    // Expose safe 4xx validation/auth messages; mask 5xx internals.
    $clientMessage = ($httpCode >= 400 && $httpCode < 500)
        ? $e->getMessage()
        : 'An unexpected server error occurred.';
    echo json_encode(['error' => $clientMessage]);
}