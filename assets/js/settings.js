import { DEFAULT_MODEL, resolveModel, getAndMigrateStoredModel } from './config.js';

/**
 * Holds the user-provided API key for the current session only.
 * Intentionally kept module-scoped (never persisted in localStorage or exposed on window).
 * @type {string}
 */
let sessionApiKey = '';

/**
 * Returns the current session API key (empty string if using server fallback).
 * @returns {string}
 */
export function getSessionApiKey() {
    return sessionApiKey;
}

/**
 * Initializes all functionality related to the settings modal.
 * @param {bootstrap.Modal} settingsModal The Bootstrap modal instance.
 */
export function initializeSettings(settingsModal) {
    // Migrate any deprecated model ID saved by returning users immediately on load.
    getAndMigrateStoredModel();

    // --- DOM Element References ---
    const settingsModalEl = document.getElementById('settingsModal');
    const settingsForm = document.getElementById('settings-form');
    const saveSettingsButton = document.getElementById('save-settings-button');
    const apiKeyInput = document.getElementById('apiKeyInput');
    const toggleApiKeyVisibilityButton = document.getElementById('toggleApiKeyVisibility');
    const modelSelector = document.getElementById('modelSelector');
    const languagePreference = document.getElementById('languagePreference');
    const typingEffectToggle = document.getElementById('typingEffectToggle');

    /**
     * Enables or disables the AI model selector based on the presence of an API key.
     */
    const updateModelSelectorState = () => {
        if (modelSelector && apiKeyInput) {
            const hasApiKey = apiKeyInput.value.trim() !== '';
            modelSelector.disabled = !hasApiKey;

            // Add a tooltip to explain why it's disabled
            if (!hasApiKey) {
                modelSelector.setAttribute('title', 'Enter an API key to change the model.');
            } else {
                modelSelector.removeAttribute('title');
            }
        }
    };

    // Populates the settings modal with values from localStorage.
    const loadSettings = () => {
        const hasSessionApiKey = sessionApiKey.trim() !== '';

        if (apiKeyInput) {
            apiKeyInput.value = sessionApiKey;
        }
        if (modelSelector) {
            if (hasSessionApiKey) {
                // If a key is present, load (and migrate if needed) the user's preferred model.
                modelSelector.value = getAndMigrateStoredModel();
            } else {
                // If no key is present, reset to the default model and update localStorage to match.
                modelSelector.value = DEFAULT_MODEL;
                localStorage.setItem('model', DEFAULT_MODEL);
            }
        }
        if (languagePreference) {
            const savedLang = localStorage.getItem('language');
            languagePreference.value = savedLang || (navigator.language === 'en-US' ? 'en-US' : 'en-GB');
        }
        if (typingEffectToggle) {
            // Default to 'true' (enabled) if not set.
            typingEffectToggle.checked = localStorage.getItem('typingEffectEnabled') !== 'false';
        }
        updateModelSelectorState();
    };

    // Saves the current values from the settings modal to localStorage.
    const saveSettings = () => {
        if (apiKeyInput) {
            sessionApiKey = apiKeyInput.value.trim();
        }
        if (modelSelector) {
            const selectedModel = sessionApiKey !== '' ? resolveModel(modelSelector.value) : DEFAULT_MODEL;
            modelSelector.value = selectedModel;
            localStorage.setItem('model', selectedModel);
        }
        if (languagePreference) {
            localStorage.setItem('language', languagePreference.value);
        }
        if (typingEffectToggle) {
            // Save the state of the typing effect toggle.
            localStorage.setItem('typingEffectEnabled', typingEffectToggle.checked);
        }

        if (settingsModal) {
            settingsModal.hide();
        }
    };

    if (settingsModalEl) {
        settingsModalEl.addEventListener('show.bs.modal', loadSettings);
    }

    if (settingsForm) {
        settingsForm.addEventListener('submit', (event) => {
            event.preventDefault();
            saveSettings();
        });
    }

    if (saveSettingsButton) {
        saveSettingsButton.addEventListener('click', saveSettings);
    }

    if (apiKeyInput) {
        apiKeyInput.addEventListener('input', updateModelSelectorState);
    }

    if (toggleApiKeyVisibilityButton && apiKeyInput) {
        toggleApiKeyVisibilityButton.addEventListener('click', () => {
            const icon = toggleApiKeyVisibilityButton.querySelector('i');
            const isPassword = apiKeyInput.type === 'password';
            apiKeyInput.type = isPassword ? 'text' : 'password';
            icon.classList.toggle('bi-eye', !isPassword);
            icon.classList.toggle('bi-eye-slash', isPassword);
        });
    }
}