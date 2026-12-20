/**
 * Shared model configuration and deprecated-model migration helpers.
 */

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
