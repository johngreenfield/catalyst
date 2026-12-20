/**
 * Shared model configuration, tool metadata registry, and deprecated-model migration helpers.
 */

export const MAX_PROMPT_LENGTH = 2000;

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export const ALLOWED_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
];

/**
 * Maps deprecated Gemini 2.5 model IDs saved in returning users' localStorage
 * to their corresponding BYOK free-tier-compatible replacements.
 */
export const MODEL_MIGRATION_MAP = {
    'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
    'gemini-2.5-flash': 'gemini-3.8-flash',
    'gemini-2.5-pro': 'gemini-4-hydrogen',
};

/**
 * Single source of truth for frontend tool metadata.
 * optionGroup: 'formalizer' | 'spoons' | null
 */
export const TOOLS = {
    general_assistant: {
        label: 'General Assistant',
        submitText: 'Ask Assistant',
        placeholder: 'Ask anything... e.g., "What are the five largest cities in Spain?"',
        optionGroup: null,
    },
    task_breakdown: {
        label: 'Task Breakdown',
        submitText: 'Break it Down',
        placeholder: 'Enter a large task to be broken down into smaller, manageable steps. e.g., "Plan a surprise birthday party."',
        optionGroup: 'spoons',
    },
    brain_dump_organizer: {
        label: 'Brain Dump Organizer',
        submitText: 'Organize Dump',
        placeholder: 'Paste your unstructured thoughts or meeting notes, and I will organize them into a coherent summary.',
        optionGroup: null,
    },
    tone_analysis: {
        label: 'Tone Analysis',
        submitText: 'Analyze Tone',
        placeholder: 'Enter a piece of text (like an email or a message) to analyze its tone. e.g., "I am not sure if this is the right approach."',
        optionGroup: null,
    },
    formalizer: {
        label: 'Formalizer',
        submitText: 'Rephrase Text',
        placeholder: 'Enter a casual sentence or phrase to make it more formal. e.g., "Hey, can you get that thing done ASAP?"',
        optionGroup: 'formalizer',
    },
    meal_muse: {
        label: 'Meal Muse',
        submitText: 'Suggest Recipe',
        placeholder: 'List some ingredients you have, and I will suggest a recipe. e.g., "chicken breast, rice, broccoli, soy sauce"',
        optionGroup: 'spoons',
    },
    deep_dive: {
        label: 'Deep Dive',
        submitText: 'Dive Deep',
        placeholder: 'Enter a topic you want to learn more about in a structured way. e.g., "The history of the internet."',
        optionGroup: null,
    },
    decision_helper: {
        label: 'Decision Helper',
        submitText: 'Help Me Decide',
        placeholder: 'Describe a decision you need to make. e.g., "Should I accept the new job offer in another city?"',
        optionGroup: null,
    },
    time_estimator: {
        label: 'Time Estimator',
        submitText: 'Estimate Time',
        placeholder: 'Describe a task or a list of tasks to get a time estimate. e.g., "Write a blog post about AI, including research and editing."',
        optionGroup: 'spoons',
    },
    routine_builder: {
        label: 'Routine Builder',
        submitText: 'Build Routine',
        placeholder: 'Describe a routine you want to build. e.g., "A 30-minute morning routine to start the day calmly."',
        optionGroup: 'spoons',
    },
    social_script_helper: {
        label: 'Social Script Helper',
        submitText: 'Generate Script',
        placeholder: 'Describe a social situation you need help with. e.g., "I need to make a phone call to my doctor to book an appointment."',
        optionGroup: 'spoons',
    },
};

const DEFAULT_TOOL_CONFIG = {
    label: 'Assistant',
    submitText: 'Process Text',
    placeholder: 'Enter your text here...',
    optionGroup: null,
};

/**
 * Returns whether the given string is a recognized tool ID.
 * @param {string|null|undefined} toolId
 * @returns {boolean}
 */
export function isValidTool(toolId) {
    return typeof toolId === 'string' && Object.prototype.hasOwnProperty.call(TOOLS, toolId);
}

/**
 * Returns metadata for a tool ID, falling back to safe defaults.
 * @param {string} toolId
 * @returns {{ label: string, submitText: string, placeholder: string, optionGroup: string|null }}
 */
export function getToolConfig(toolId) {
    return isValidTool(toolId) ? TOOLS[toolId] : DEFAULT_TOOL_CONFIG;
}

/**
 * Resolves a stored or requested model ID to a valid current model ID,
 * migrating deprecated IDs and falling back to DEFAULT_MODEL when unknown.
 * @param {string|null|undefined} modelId
 * @returns {string}
 */
export function resolveModel(modelId) {
    if (typeof modelId !== 'string' || modelId.trim() === '') {
        return DEFAULT_MODEL;
    }
    const trimmed = modelId.trim();
    const migrated = MODEL_MIGRATION_MAP[trimmed] || trimmed;
    return ALLOWED_MODELS.includes(migrated) ? migrated : DEFAULT_MODEL;
}

/**
 * Reads the saved model preference from localStorage, migrates it if needed,
 * and persists the normalized model ID back to localStorage.
 * @returns {string}
 */
export function getAndMigrateStoredModel() {
    const rawStored = localStorage.getItem('model');
    const resolved = resolveModel(rawStored);
    if (rawStored !== null && rawStored !== resolved) {
        localStorage.setItem('model', resolved);
    }
    return resolved;
}
