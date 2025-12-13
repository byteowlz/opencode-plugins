/**
 * Auto-Retry Plugin
 * 
 * Automatically retries on transient errors (like token refresh failures)
 * with configurable number of retries and exponential backoff.
 * 
 * Configuration (via environment variables):
 *   OPENCODE_RETRY_MAX_RETRIES  - Maximum number of retries (default: 3)
 *   OPENCODE_RETRY_BASE_DELAY   - Base delay in ms (default: 1000)
 *   OPENCODE_RETRY_MAX_DELAY    - Maximum delay in ms (default: 30000)
 *   OPENCODE_RETRY_BACKOFF_MULT - Backoff multiplier (default: 2)
 */

export const AutoRetryPlugin = async ({ project, client, $, directory, worktree }) => {
  // Configuration with defaults
  const config = {
    maxRetries: parseInt(process.env.OPENCODE_RETRY_MAX_RETRIES || "3", 10),
    baseDelayMs: parseInt(process.env.OPENCODE_RETRY_BASE_DELAY || "1000", 10),
    maxDelayMs: parseInt(process.env.OPENCODE_RETRY_MAX_DELAY || "30000", 10),
    backoffMultiplier: parseFloat(process.env.OPENCODE_RETRY_BACKOFF_MULT || "2"),
  }

  // Patterns that indicate retryable errors
  const retryablePatterns = [
    /token refresh failed/i,
    /rate limit/i,
    /429/,
    /503/,
    /502/,
    /504/,
    /timeout/i,
    /ECONNRESET/i,
    /ETIMEDOUT/i,
    /ENOTFOUND/i,
    /network error/i,
    /service unavailable/i,
    /temporarily unavailable/i,
    /overloaded/i,
  ]

  // Track retry state per session
  const sessionRetryState = new Map()

  // Calculate delay with exponential backoff and jitter
  const calculateDelay = (attempt) => {
    const exponentialDelay = config.baseDelayMs * Math.pow(config.backoffMultiplier, attempt)
    const cappedDelay = Math.min(exponentialDelay, config.maxDelayMs)
    // Add jitter (0-25% of the delay)
    const jitter = cappedDelay * Math.random() * 0.25
    return Math.floor(cappedDelay + jitter)
  }

  // Check if error message matches retryable patterns
  const isRetryableError = (errorMessage) => {
    if (!errorMessage) return false
    return retryablePatterns.some((pattern) => pattern.test(errorMessage))
  }

  // Sleep helper
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // Log helper
  const log = (message) => {
    console.log(`[auto-retry] ${message}`)
  }

  return {
    event: async ({ event }) => {
      // Handle session errors
      if (event.type === "session.error") {
        const sessionID = event.properties?.sessionID
        const errorMessage = event.properties?.error || event.properties?.message || ""

        if (!sessionID) {
          return
        }

        // Check if this is a retryable error
        if (!isRetryableError(errorMessage)) {
          log(`Non-retryable error: ${errorMessage}`)
          return
        }

        // Get or initialize retry state for this session
        let state = sessionRetryState.get(sessionID)
        if (!state) {
          state = { attempts: 0, lastError: null }
          sessionRetryState.set(sessionID, state)
        }

        // Check if we've exceeded max retries
        if (state.attempts >= config.maxRetries) {
          log(`Max retries (${config.maxRetries}) exceeded for session ${sessionID}`)
          sessionRetryState.delete(sessionID)
          return
        }

        // Increment attempt counter
        state.attempts++
        state.lastError = errorMessage

        // Calculate delay
        const delay = calculateDelay(state.attempts - 1)

        log(`Retryable error detected: ${errorMessage}`)
        log(`Attempt ${state.attempts}/${config.maxRetries} - waiting ${delay}ms before retry...`)

        // Wait before retry
        await sleep(delay)

        // Attempt to resume/retry the session
        try {
          // Get the session to find the last message
          const session = await client.session.get({ path: { id: sessionID } })
          
          if (session) {
            log(`Resuming session ${sessionID}...`)
            // Resume the session by sending a continue signal
            await client.session.chat({
              path: { id: sessionID },
              body: {
                parts: [{ type: "text", text: "/continue" }],
              },
            })
            log(`Retry initiated for session ${sessionID}`)
          }
        } catch (retryError) {
          log(`Failed to retry session: ${retryError.message}`)
        }
      }

      // Reset retry state on successful completion
      if (event.type === "session.idle") {
        const sessionID = event.properties?.sessionID
        if (sessionID && sessionRetryState.has(sessionID)) {
          log(`Session ${sessionID} completed successfully, clearing retry state`)
          sessionRetryState.delete(sessionID)
        }
      }

      // Clean up state when session is deleted
      if (event.type === "session.deleted") {
        const sessionID = event.properties?.sessionID
        if (sessionID) {
          sessionRetryState.delete(sessionID)
        }
      }
    },
  }
}
