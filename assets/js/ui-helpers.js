/**
 * Contains helper functions for manipulating the user interface.
 */

let streamIntervalId = null; // To manage the text streaming interval
let streamResolve = null; // To hold the resolve function of the current stream promise

/**
 * Updates the text of the submit button to be more descriptive of the selected tool's action.
 * @param {string} tool The identifier for the selected tool (e.g., 'task_breakdown').
 */
export function updateSubmitButtonText(tool) {
    const buttonTextSpan = document.querySelector('#submit-button .button-text');
    if (!buttonTextSpan) return;

    let buttonText = 'Process Text'; // Default text
    switch (tool) {
        case 'general_assistant':
            buttonText = 'Ask Assistant';
            break;
        case 'task_breakdown':
            buttonText = 'Break it Down';
            break;
        case 'brain_dump_organizer':
            buttonText = 'Organize Dump';
            break;
        case 'tone_analysis':
            buttonText = 'Analyze Tone';
            break;
        case 'formalizer':
            buttonText = 'Rephrase Text';
            break;
        case 'meal_muse':
            buttonText = 'Suggest Recipe';
            break;
        case 'deep_dive':
            buttonText = 'Dive Deep';
            break;
        case 'time_estimator':
            buttonText = 'Estimate Time';
            break;
        case 'decision_helper':
            buttonText = 'Help Me Decide';
            break;
        case 'routine_builder':
            buttonText = 'Build Routine';
            break;
        case 'social_script_helper':
            buttonText = 'Generate Script';
            break;
        default:
            break;
    }
    buttonTextSpan.textContent = buttonText;
}

/**
 * A map of placeholder messages for the prompt input, specific to each tool.
 */
const promptPlaceholders = {
    general_assistant: 'Ask anything... e.g., "What are the five largest cities in Spain?"',
    task_breakdown: 'Enter a large task to be broken down into smaller, manageable steps. e.g., "Plan a surprise birthday party."',
    brain_dump_organizer: 'Paste your unstructured thoughts or meeting notes, and I will organize them into a coherent summary.',
    tone_analysis: 'Enter a piece of text (like an email or a message) to analyze its tone. e.g., "I am not sure if this is the right approach."',
    formalizer: 'Enter a casual sentence or phrase to make it more formal. e.g., "Hey, can you get that thing done ASAP?"',
    meal_muse: 'List some ingredients you have, and I will suggest a recipe. e.g., "chicken breast, rice, broccoli, soy sauce"',
    deep_dive: 'Enter a topic you want to learn more about in a structured way. e.g., "The history of the internet."',
    time_estimator: 'Describe a task or a list of tasks to get a time estimate. e.g., "Write a blog post about AI, including research and editing."',
    decision_helper: 'Describe a decision you need to make. e.g., "Should I accept the new job offer in another city?"',
    routine_builder: 'Describe a routine you want to build. e.g., "A 30-minute morning routine to start the day calmly."',
    social_script_helper: 'Describe a social situation you need help with. e.g., "I need to make a phone call to my doctor to book an appointment."',
    // Default placeholder if a tool is not in this map.
    default: 'Enter your text here...'
};

/**
 * Updates the placeholder text of the prompt input based on the selected tool.
 * @param {string} tool The identifier for the selected tool.
 */
export function updatePromptPlaceholder(tool) {
    const promptInput = document.getElementById('prompt-input');
    if (!promptInput) return;

    const placeholderText = promptPlaceholders[tool] || promptPlaceholders.default;
    promptInput.setAttribute('placeholder', placeholderText);
}
/**
 * Builds a flat sequence of lightweight DOM operations from a sanitized DOM subtree
 * so text can be revealed progressively in O(N) time without re-parsing Markdown.
 * @param {Node} rootNode
 * @returns {Array<object>}
 */
function buildRenderOps(rootNode) {
    const ops = [];

    function walk(node) {
        for (const child of node.childNodes) {
            if (child.nodeType === Node.TEXT_NODE) {
                const value = child.nodeValue || '';
                if (value === '') continue;
                // Group each word with its trailing whitespace so we never waste a tick on spaces alone.
                const tokens = value.match(/\S+\s*|\s+/g);
                if (tokens) {
                    for (const token of tokens) {
                        ops.push({ type: 'text', value: token });
                    }
                }
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                ops.push({ type: 'enter', node: child.cloneNode(false) });
                walk(child);
                ops.push({ type: 'exit' });
            }
        }
    }

    walk(rootNode);
    return ops;
}

/**
 * Renders text into an element. Parses Markdown and sanitizes HTML once, then either
 * renders immediately or progressively reveals text tokens in O(N) time when the
 * 'typingEffectEnabled' setting is active.
 * @param {HTMLElement} element The container element to display the text in.
 * @param {string} text The full Markdown text to render.
 * @param {number} [speed=40] The delay in milliseconds between each reveal tick.
 * @returns {Promise<void>} A promise that resolves when rendering is complete or stopped.
 */
const DEFAULT_STREAMING_SPEED = 40; // Milliseconds
const TOKENS_PER_TICK = 2; // Reveal 2 word-tokens per tick for smooth, responsive pacing
export function streamText(element, text, speed = DEFAULT_STREAMING_SPEED) {
    return new Promise(resolve => {
        clearStream(); // Clear any lingering interval and resolve previous promise
        streamResolve = resolve;
        element.dataset.rawText = text; // Store the original markdown text for copying

        // Parse Markdown once and sanitize the resulting HTML once.
        const safeHtml = DOMPurify.sanitize(marked.parse(text));
        const typingEffectEnabled = localStorage.getItem('typingEffectEnabled') !== 'false';

        if (!typingEffectEnabled) {
            element.innerHTML = safeHtml;
            if (streamResolve) {
                streamResolve();
                streamResolve = null;
            }
            return;
        }

        const template = document.createElement('template');
        template.innerHTML = safeHtml;
        const ops = buildRenderOps(template.content);

        element.replaceChildren();
        const parentStack = [element];
        let activeTextNode = null;
        let opIndex = 0;

        streamIntervalId = setInterval(() => {
            if (!streamIntervalId) return;

            let revealedTokens = 0;
            while (opIndex < ops.length && revealedTokens < TOKENS_PER_TICK) {
                const op = ops[opIndex++];
                const currentParent = parentStack[parentStack.length - 1];

                if (op.type === 'enter') {
                    currentParent.appendChild(op.node);
                    parentStack.push(op.node);
                    activeTextNode = null;
                } else if (op.type === 'exit') {
                    if (parentStack.length > 1) {
                        parentStack.pop();
                    }
                    activeTextNode = null;
                } else if (op.type === 'text') {
                    if (!activeTextNode || activeTextNode.parentNode !== currentParent) {
                        activeTextNode = document.createTextNode('');
                        currentParent.appendChild(activeTextNode);
                    }
                    activeTextNode.nodeValue += op.value;
                    // Only count visible non-whitespace tokens toward the per-tick budget.
                    if (op.value.trim() !== '') {
                        revealedTokens++;
                    }
                }
            }

            if (opIndex >= ops.length) {
                clearInterval(streamIntervalId);
                streamIntervalId = null;
                if (streamResolve) {
                    streamResolve();
                    streamResolve = null;
                }
            }
        }, speed);
    });
}

/** Clears any active text streaming interval. */
export function clearStream() {
    if (streamIntervalId) {
        clearInterval(streamIntervalId);
        streamIntervalId = null;
    }
    if (streamResolve) {
        streamResolve(); // Resolve any pending promise
        streamResolve = null;
    }
}