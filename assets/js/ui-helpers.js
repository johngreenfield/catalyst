/**
 * Contains helper functions for manipulating the user interface.
 */

import { getToolConfig } from './config.js';

let streamIntervalId = null; // To manage the text reveal interval
let streamResolve = null; // To hold the resolve function of the current reveal promise
let streamElement = null; // To clear aria-busy when stopped early

/**
 * Announces a status message once to screen readers via the dedicated live region.
 * @param {string} message
 */
export function announceStatus(message) {
    const announcer = document.getElementById('status-announcer');
    if (!announcer) return;
    // Clear briefly before setting so repeated identical messages are still announced.
    announcer.textContent = '';
    requestAnimationFrame(() => {
        announcer.textContent = message;
    });
}

/**
 * Updates the text of the submit button to be more descriptive of the selected tool's action.
 * @param {string} tool The identifier for the selected tool (e.g., 'task_breakdown').
 */
export function updateSubmitButtonText(tool) {
    const buttonTextSpan = document.querySelector('#submit-button .button-text');
    if (!buttonTextSpan) return;
    buttonTextSpan.textContent = getToolConfig(tool).submitText;
}

/**
 * Updates the placeholder text of the prompt input based on the selected tool.
 * @param {string} tool The identifier for the selected tool.
 */
export function updatePromptPlaceholder(tool) {
    const promptInput = document.getElementById('prompt-input');
    if (!promptInput) return;
    promptInput.setAttribute('placeholder', getToolConfig(tool).placeholder);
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
        streamElement = element;
        element.dataset.rawText = text; // Store the original markdown text for copying

        // Parse Markdown once and sanitize the resulting HTML once.
        const safeHtml = DOMPurify.sanitize(marked.parse(text));
        const typingEffectEnabled = localStorage.getItem('typingEffectEnabled') !== 'false';

        if (!typingEffectEnabled) {
            element.innerHTML = safeHtml;
            element.setAttribute('aria-busy', 'false');
            streamElement = null;
            if (streamResolve) {
                streamResolve();
                streamResolve = null;
            }
            return;
        }

        element.setAttribute('aria-busy', 'true');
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
                if (streamElement) {
                    streamElement.setAttribute('aria-busy', 'false');
                    streamElement = null;
                }
                if (streamResolve) {
                    streamResolve();
                    streamResolve = null;
                }
            }
        }, speed);
    });
}

/** Clears any active text reveal interval. */
export function clearStream() {
    if (streamIntervalId) {
        clearInterval(streamIntervalId);
        streamIntervalId = null;
    }
    if (streamElement) {
        streamElement.setAttribute('aria-busy', 'false');
        streamElement = null;
    }
    if (streamResolve) {
        streamResolve(); // Resolve any pending promise
        streamResolve = null;
    }
}
