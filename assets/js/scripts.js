/**
 *  --- Catalyst App Client Scripts ---
 * Author: John Greenfield
 * Website: https://johngreenfield.dev/catalyst/
 * Github: https://github.com/johngreenfield/catalyst
 * Version: 0.7
 */

import { getToolConfig, isValidTool, MAX_PROMPT_LENGTH } from './config.js';
import { updateSubmitButtonText, updatePromptPlaceholder } from './ui-helpers.js';
import { initializeTheme } from './theme.js';
import { initializeSettings } from './settings.js';
import { initializeShortcuts } from './shortcuts.js';
import { processPrompt, cancelActiveRequest } from './api.js';
import { copyToClipboard } from './clipboard.js';

/**
 * Main entry point for the application's client-side logic.
 * This function sets up all initial event listeners and page state once the DOM is fully loaded.
 */
document.addEventListener('DOMContentLoaded', () => {
    // --- DOM Element References ---
    const submitButton = document.getElementById('submit-button'),
          clearButton = document.getElementById('clear-button'),
          toolSelector = document.getElementById('tool-selector'),
          spoonsSelect = document.getElementById('spoons-select'),
          formalityLevel = document.getElementById('formalityLevel'),
          scrollToBottomButton = document.getElementById('scroll-to-bottom-button'),
          stopButton = document.getElementById('stop-button'),
          resultContainer = document.getElementById('result-container'),
          copyButton = document.getElementById('copy-result-button'),
          spoonsOptions = document.getElementById('spoons-options'),
          formalizerOptions = document.getElementById('formalizer-options'),
          promptInput = document.getElementById('prompt-input'),
          promptFeedback = document.getElementById('prompt-feedback'),
          promptCharCount = document.getElementById('prompt-char-count'),
          helpModalEl = document.getElementById('helpModal'),
          settingsModalEl = document.getElementById('settingsModal');

    let helpModal;
    let settingsModal;

    if (helpModalEl) {
        helpModal = new bootstrap.Modal(helpModalEl);
    }

    if (settingsModalEl) {
        settingsModal = new bootstrap.Modal(settingsModalEl);
    }

    /**
     * Shows or clears inline validation feedback on #prompt-input.
     * @param {string} message Empty string clears validation state.
     */
    const setPromptValidationError = (message) => {
        if (!promptInput || !promptFeedback) return;
        if (message) {
            promptInput.classList.add('is-invalid');
            promptInput.setAttribute('aria-invalid', 'true');
            promptFeedback.textContent = message;
        } else {
            promptInput.classList.remove('is-invalid');
            promptInput.removeAttribute('aria-invalid');
            promptFeedback.textContent = '';
        }
    };

    /**
     * Updates the live character counter under #prompt-input.
     */
    const updateCharCounter = () => {
        if (!promptInput || !promptCharCount) return;
        const length = promptInput.value.length;
        promptCharCount.textContent = `${length} / ${MAX_PROMPT_LENGTH}`;
        const isOverLimit = length > MAX_PROMPT_LENGTH;
        promptCharCount.classList.toggle('text-danger', isOverLimit);
        promptCharCount.classList.toggle('fw-semibold', isOverLimit);

        if (isOverLimit) {
            setPromptValidationError(`Prompt is too long. Please limit your input to ${MAX_PROMPT_LENGTH} characters.`);
        } else if (promptInput.classList.contains('is-invalid') && promptInput.value.trim() !== '') {
            setPromptValidationError('');
        }
    };

    /**
     * Applies UI state (option group visibility, submit button label, placeholder)
     * for the selected tool from the centralized TOOLS registry.
     * @param {string} selectedTool
     */
    const applyToolState = (selectedTool) => {
        const { optionGroup } = getToolConfig(selectedTool);

        if (formalizerOptions) {
            formalizerOptions.style.display = optionGroup === 'formalizer' ? 'block' : 'none';
        }
        if (spoonsOptions) {
            spoonsOptions.style.display = optionGroup === 'spoons' ? 'block' : 'none';
        }

        updateSubmitButtonText(selectedTool);
        updatePromptPlaceholder(selectedTool);
    };

    // Restore Spoons level for the current session (if previously chosen).
    if (spoonsSelect) {
        const savedSpoons = sessionStorage.getItem('spoons');
        if (savedSpoons && ['1', '2', '3'].includes(savedSpoons)) {
            spoonsSelect.value = savedSpoons;
        }
        spoonsSelect.addEventListener('change', () => {
            sessionStorage.setItem('spoons', spoonsSelect.value);
        });
    }

    // Support PWA manifest shortcuts (e.g. /?tool=task_breakdown).
    if (toolSelector) {
        const urlTool = new URLSearchParams(window.location.search).get('tool');
        if (isValidTool(urlTool)) {
            toolSelector.value = urlTool;
        }
        toolSelector.addEventListener('change', () => {
            applyToolState(toolSelector.value);
        });
        applyToolState(toolSelector.value);
    }

    if (promptInput) {
        promptInput.addEventListener('input', updateCharCounter);
        updateCharCounter();
    }

    if (submitButton) {
        submitButton.addEventListener('click', () => {
            const selectedTool = toolSelector.value;
            const text = promptInput ? promptInput.value : '';

            if (text.trim() === '') {
                setPromptValidationError('Please enter some text before submitting.');
                if (promptInput) promptInput.focus();
                return;
            }

            if (text.length > MAX_PROMPT_LENGTH) {
                setPromptValidationError(`Prompt is too long. Please limit your input to ${MAX_PROMPT_LENGTH} characters.`);
                if (promptInput) promptInput.focus();
                return;
            }

            setPromptValidationError('');
            resultContainer.classList.remove('is-placeholder');

            // Prepare the payload object with common and tool-specific parameters
            const payload = {
                tool: selectedTool,
                text,
            };

            const { optionGroup } = getToolConfig(selectedTool);
            if (optionGroup === 'formalizer' && formalityLevel) {
                payload.formality = formalityLevel.value;
            } else if (optionGroup === 'spoons' && spoonsSelect) {
                payload.spoons = spoonsSelect.value;
            }

            processPrompt(payload);
        });
    }

    if (stopButton) {
        stopButton.addEventListener('click', () => {
            cancelActiveRequest();
        });
    }

    if (clearButton) {
        clearButton.addEventListener('click', () => {
            cancelActiveRequest();
            setPromptValidationError('');

            if (promptInput) {
                promptInput.value = '';
                updateCharCounter();
                promptInput.focus();
            }
            if (resultContainer) {
                resultContainer.replaceChildren();
                resultContainer.classList.add('is-placeholder');
                if (resultContainer.dataset.rawText) {
                    delete resultContainer.dataset.rawText;
                }
            }
            if (copyButton) {
                copyButton.style.display = 'none';
            }
            if (scrollToBottomButton) {
                scrollToBottomButton.classList.remove('show');
            }
        });
    }

    if (copyButton && resultContainer) {
        copyButton.addEventListener('click', async () => {
            // Copy the raw markdown from the data attribute, not the rendered innerText.
            const textToCopy = resultContainer.dataset.rawText || resultContainer.innerText;

            if (!textToCopy || textToCopy.trim() === '') {
                return; // Don't copy placeholder text
            }
            try {
                await copyToClipboard(textToCopy);
                // --- Success UI feedback ---
                const icon = copyButton.querySelector('i');
                copyButton.setAttribute('data-original-icon-class', icon.className);

                icon.className = 'bi bi-check-lg';
                copyButton.classList.add('btn-success');
                copyButton.classList.remove('btn-outline-secondary');
                copyButton.setAttribute('title', 'Copied!');

                setTimeout(() => {
                    icon.className = copyButton.getAttribute('data-original-icon-class');
                    copyButton.classList.remove('btn-success');
                    copyButton.classList.add('btn-outline-secondary');
                    copyButton.setAttribute('title', 'Copy to clipboard');
                }, 2000);
            } catch (err) {
                // --- Failure UI feedback ---
                console.error('Failed to copy text: ', err);
                copyButton.setAttribute('title', 'Copy failed!');
            }
        });
    }

    // --- Scroll-to-Bottom Button Logic ---
    if (scrollToBottomButton && resultContainer) {
        const checkScrollButtonVisibility = () => {
            const scrollThreshold = 10; // A small pixel threshold
            const isAtBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - scrollThreshold;
            const hasResults = resultContainer.innerText.trim() !== '';

            if (!isAtBottom && hasResults) {
                scrollToBottomButton.classList.add('show');
            } else {
                scrollToBottomButton.classList.remove('show');
            }
        };

        // Check visibility on user scroll.
        window.addEventListener('scroll', checkScrollButtonVisibility);

        // Check visibility when the result container's size changes.
        const resizeObserver = new ResizeObserver(checkScrollButtonVisibility);
        resizeObserver.observe(resultContainer);

        // Handle the click event to scroll down smoothly.
        scrollToBottomButton.addEventListener('click', () => {
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        });
    }

    initializeTheme();
    initializeSettings(settingsModal);
    initializeShortcuts(helpModal, settingsModal);
});

// PWA Service Worker Registration
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(err => {
            console.error('ServiceWorker registration failed:', err);
        });
    });
}
