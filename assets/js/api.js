/**
 * Handles all communication with the backend API.
 */

import { streamText, clearStream, announceStatus } from './ui-helpers.js';
import { getSessionApiKey } from './settings.js';
import { DEFAULT_MODEL, getAndMigrateStoredModel } from './config.js';

let activeAbortController = null;
let activeRequestId = 0;

/**
 * Cancels any in-flight API fetch request and stops any active typing effect.
 */
export function cancelActiveRequest() {
    if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
    }
    clearStream();
}

/**
 * Manages the UI loading state by enabling/disabling buttons and showing/hiding spinners.
 * @param {boolean} isLoading - Whether to enter or exit the loading state.
 */
function setLoadingState(isLoading) {
    const submitButton = document.getElementById('submit-button');
    const clearButton = document.getElementById('clear-button');
    const stopButton = document.getElementById('stop-button');
    const spinner = submitButton.querySelector('.spinner-border');
    const resultContainer = document.getElementById('result-container');

    submitButton.disabled = isLoading;
    clearButton.disabled = isLoading;
    stopButton.style.display = isLoading ? 'inline-block' : 'none';
    resultContainer.setAttribute('aria-busy', isLoading ? 'true' : 'false');

    if (isLoading) {
        spinner.classList.remove('d-none');
        resultContainer.innerHTML = `<div class="d-flex justify-content-center align-items-center" style="min-height: 100px;">
            <div class="spinner-border" role="status">
                <span class="visually-hidden">Loading...</span>
            </div>
        </div>`;
    } else {
        spinner.classList.add('d-none');
    }
}

/**
 * Creates a base fetch request, automatically adding content-type and authorization headers.
 * @param {string} url The URL to fetch.
 * @param {object} options Standard fetch options object.
 * @returns {Promise<object>} The JSON response data.
 * @throws {Error} If the network request fails or the API returns an error.
 */
async function baseFetch(url, options = {}) {
  // Retrieve the key from the module-scoped in-memory session store.
  const apiKey = getSessionApiKey();

  const headers = {
    'Content-Type': 'application/json',
    ...options.headers // Allow overriding of default headers
  };
  if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(url, {
      ...options,
      headers: headers
  });

  const rawBody = await response.text();
  let data = null;
  if (rawBody.trim() !== '') {
      try {
          data = JSON.parse(rawBody);
      } catch {
          data = null;
      }
  }

  if (!response.ok) {
      const error = new Error((data && data.error) || `Request failed with status ${response.status}`);
      error.status = response.status;
      error.details = (data && data.details) || null;
      error.isNonJson = !data;
      throw error;
  }

  if (!data) {
      const error = new Error('Received an unexpected non-JSON response from the server.');
      error.status = response.status;
      error.isNonJson = true;
      throw error;
  }

  return data;
}


/**
 * Fetches the API response from the backend.
 * @param {object} payload - The data to send to the API.
 * @param {AbortSignal} [signal] - Optional AbortSignal to cancel the request.
 * @returns {Promise<string>} The result text from the API.
 * @throws {Error} If the network request fails or the API returns an error.
 */
async function fetchApiResponse(payload, signal) {
    const data = await baseFetch('/api/gemini/handler.php', {
        method: 'POST',
        body: JSON.stringify(payload),
        signal
    });

    if (!data.result) {
        throw new Error('No valid result was returned from the API.');
    }

    return data.result;
}

/**
 * Maps an API or network error into a calm, actionable message for the user.
 * @param {Error} error
 * @returns {{ variant: string, title: string, message: string, detail: string|null }}
 */
function classifyApiError(error) {
    const isNetworkError = !navigator.onLine
        || (error instanceof TypeError && /fetch|network/i.test(error.message || ''));

    if (isNetworkError) {
        return {
            variant: 'alert-warning',
            title: 'Connection issue: ',
            message: 'Could not reach the server. Please check your internet connection and try again.',
            detail: null
        };
    }

    const status = error.status;
    const rawDetail = error.details && typeof error.details === 'object' && typeof error.details.message === 'string'
        ? error.details.message
        : null;

    switch (status) {
        case 400:
            return {
                variant: 'alert-warning',
                title: 'Check your input: ',
                message: error.message || 'The request could not be processed. Please review your input and try again.',
                detail: null
            };
        case 401:
            return {
                variant: 'alert-danger',
                title: 'API key not accepted: ',
                message: 'Your Gemini API key appears to be invalid or revoked. Open Settings to check your key, or clear it to use the free default.',
                detail: null
            };
        case 404:
            return {
                variant: 'alert-danger',
                title: 'Model unavailable: ',
                message: 'The selected AI model is not available for this API key. Open Settings and try switching to Gemini 3.5 Flash-Lite (Default).',
                detail: null
            };
        case 422:
            return {
                variant: 'alert-warning',
                title: 'Response filtered: ',
                message: error.message || 'The model could not complete this request due to safety or content guidelines. Try rephrasing your prompt.',
                detail: null
            };
        case 429:
            return {
                variant: 'alert-warning',
                title: 'Rate limit reached: ',
                message: 'Too many requests for this model or API key right now. Wait a moment and try again, or switch to Gemini 3.5 Flash-Lite in Settings for higher free-tier limits.',
                detail: null
            };
        case 408:
        case 502:
        case 504:
            return {
                variant: 'alert-warning',
                title: 'Service timeout: ',
                message: 'The AI service took too long to respond or is temporarily unavailable. Please try again in a moment.',
                detail: null
            };
        default:
            if ((status && status >= 500) || error.isNonJson) {
                return {
                    variant: 'alert-danger',
                    title: 'Server error: ',
                    message: 'Something went wrong on the server. Please try again in a moment.',
                    detail: null
                };
            }
            return {
                variant: 'alert-danger',
                title: 'Something went wrong: ',
                message: error.message || 'An unexpected error occurred. Please try again.',
                detail: rawDetail
            };
    }
}

/**
 * Displays a formatted error message in a specified container using safe DOM APIs.
 * @param {Error} error The error object to handle.
 * @param {HTMLElement} container The DOM element to display the error message in.
 */
function handleApiError(error, container) {
    console.error('API Error:', error);
    container.replaceChildren();

    const { variant, title, message, detail } = classifyApiError(error);

    const alertDiv = document.createElement('div');
    alertDiv.className = `alert ${variant}`;
    alertDiv.setAttribute('role', 'alert');

    const strong = document.createElement('strong');
    strong.textContent = title;
    alertDiv.append(strong, document.createTextNode(message));

    if (detail) {
        const small = document.createElement('small');
        small.textContent = `Details: ${detail}`;
        alertDiv.append(document.createElement('br'), small);
    }

    container.appendChild(alertDiv);
}
/**
 * Main function to handle the API request based on the selected tool.
 * It orchestrates the process of getting user input, showing a loading state,
 * calling the API, and displaying the result.
 * @param {object} payload The payload object for the API request.
 * @param {string} payload.tool The identifier for the selected tool.
 * @param {string} payload.text The user's input text.
 * @param {string} [payload.formality] The formality level for the 'formalizer' tool.
 * @param {number|string} [payload.spoons] The spoon count for energy-related tools.
 */
export async function processPrompt(payload) {
    const inputText = (payload.text || '').trim();
    const resultContainer = document.getElementById('result-container');
    const copyButton = document.getElementById('copy-result-button');

    if (!inputText) {
        return;
    }

    resultContainer.classList.remove('is-placeholder');
    resultContainer.replaceChildren();


    // --- Prepare UI for new request ---
    cancelActiveRequest();
    if (copyButton) copyButton.style.display = 'none';
    if (resultContainer.dataset.rawText) delete resultContainer.dataset.rawText;

    const requestId = ++activeRequestId;
    const controller = new AbortController();
    activeAbortController = controller;

    setLoadingState(true);
    announceStatus('Generating response.');

    try {
        // --- 1. Prepare API Request ---
        const hasSessionApiKey = getSessionApiKey().trim() !== '';
        const model = hasSessionApiKey ? getAndMigrateStoredModel() : DEFAULT_MODEL;
        const language = localStorage.getItem('language') || 'en-GB';
        payload.model = model;
        payload.language = language;

        // --- 2. Make API Call ---
        const resultText = await fetchApiResponse(payload, controller.signal);

        // --- 3. Stream and Display Result ---
        await streamText(resultContainer, resultText, 40);

        if (activeRequestId === requestId && copyButton && resultContainer.innerText.trim() !== '') {
            copyButton.style.display = 'block';
        }
        if (activeRequestId === requestId) {
            announceStatus('Response ready.');
        }
    } catch (error) {
        if (activeRequestId !== requestId) {
            return;
        }
        if (error.name === 'AbortError') {
            // User intentionally cancelled the in-flight request; restore placeholder cleanly.
            if (!resultContainer.dataset.rawText) {
                resultContainer.replaceChildren();
                resultContainer.classList.add('is-placeholder');
            }
            announceStatus('Generation stopped.');
            return;
        }
        handleApiError(error, resultContainer);
        announceStatus('An error occurred while generating the response.');
    } finally {
        if (activeAbortController === controller) {
            activeAbortController = null;
        }
        // Only reset loading UI if no newer request has superseded this one.
        if (activeRequestId === requestId) {
            setLoadingState(false);
        }
    }
}