/**
 * Tmux Window Rename Plugin
 * 
 * Automatically renames the current tmux window when OpenCode starts:
 *   Format: "reponame (branch) - opencode"
 * 
 * On exit, removes the " - opencode" suffix to restore the original name.
 */

import { basename } from "path"
import { execSync } from "child_process"

export const TmuxWindowPlugin = async ({ project, client, $, directory, worktree }) => {
  // Check if we're in a tmux session
  const inTmux = !!process.env.TMUX
  
  if (!inTmux) {
    return {}
  }
  
  let windowRenamed = false
  
  // Set tmux window name
  const setWindowName = async (name) => {
    try {
      await $`tmux rename-window ${name}`
      return true
    } catch (e) {
      return false
    }
  }
  
  // Set tmux window name (sync version for cleanup)
  const setWindowNameSync = (name) => {
    try {
      execSync(`tmux rename-window "${name}"`)
      return true
    } catch (e) {
      return false
    }
  }
  
  // Get git repo name
  const getRepoName = async () => {
    try {
      const result = await $`git rev-parse --show-toplevel`.text()
      return basename(result.trim())
    } catch (e) {
      // Fallback to directory name if not a git repo
      return basename(directory)
    }
  }
  
  // Get git branch name
  const getBranchName = async () => {
    try {
      const result = await $`git rev-parse --abbrev-ref HEAD`.text()
      return result.trim()
    } catch (e) {
      return null
    }
  }
  
  // Build the window name
  const buildWindowName = async () => {
    const repoName = await getRepoName()
    const branchName = await getBranchName()
    
    if (branchName) {
      return `${repoName} (${branchName}) - opencode`
    }
    return `${repoName} - opencode`
  }
  
  // Restore window name (remove " - opencode" suffix)
  const restoreWindowName = () => {
    if (!windowRenamed) return
    
    try {
      const currentName = execSync("tmux display-message -p '#W'", { encoding: "utf8" }).trim()
      if (currentName && currentName.endsWith(" - opencode")) {
        const restoredName = currentName.replace(/ - opencode$/, "")
        setWindowNameSync(restoredName)
      }
    } catch (e) {
      // Silent fail on cleanup
    }
  }
  
  // Run on startup
  try {
    const newWindowName = await buildWindowName()
    const success = await setWindowName(newWindowName)
    
    if (success) {
      windowRenamed = true
      console.log(`[tmux-window] Renamed window to: ${newWindowName}`)
    }
  } catch (e) {
    console.error(`[tmux-window] Failed to rename window: ${e.message}`)
  }
  
  return {
    event: async ({ event }) => {
      // Update window name when branch changes
      if (event.type === "session.idle" || event.type === "session.updated") {
        if (windowRenamed) {
          try {
            const newWindowName = await buildWindowName()
            await setWindowName(newWindowName)
          } catch (e) {
            // Silent fail on update
          }
        }
      }
      
      // Restore window name on instance disposal (quit)
      if (event.type === "server.instance.disposed") {
        restoreWindowName()
      }
    },
  }
}
