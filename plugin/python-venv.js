/**
 * Python Virtual Environment Activation Plugin
 * 
 * Automatically detects Python projects and activates .venv on startup.
 * Cross-platform support for macOS, Linux, and Windows.
 * 
 * Detection criteria (any of):
 * - .venv directory exists
 * - pyproject.toml exists
 * - requirements.txt exists
 * - setup.py exists
 * - Pipfile exists
 * - uv.lock exists
 */

import { existsSync } from "fs"
import { join } from "path"

export const PythonVenvPlugin = async ({ project, client, $, directory, worktree }) => {
  const platform = process.platform
  
  // Helper function to send cross-platform notifications
  const sendNotification = async (title, message) => {
    try {
      const escapeForShell = (str) => str.replace(/"/g, '\\"').replace(/`/g, '\\`').replace(/\$/g, '\\$')
      const safeTitle = escapeForShell(title)
      const safeMessage = escapeForShell(message)
      
      if (platform === 'darwin') {
        await $`osascript -e 'display notification "${safeMessage}" with title "${safeTitle}"'`
      } else if (platform === 'linux') {
        try {
          await $`notify-send "${safeTitle}" "${safeMessage}"`
        } catch (e) {
          try {
            await $`zenity --notification --text="${safeTitle}: ${safeMessage}"`
          } catch (e2) {
            // Silent fallback
          }
        }
      } else if (platform === 'win32') {
        const psCommand = `[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; $notify = New-Object System.Windows.Forms.NotifyIcon; $notify.Icon = [System.Drawing.SystemIcons]::Information; $notify.Visible = $true; $notify.ShowBalloonTip(5000, '${safeTitle}', '${safeMessage}', [System.Windows.Forms.ToolTipIcon]::Info)`
        await $`powershell -Command "${psCommand}"`
      }
    } catch (error) {
      // Silent fail
    }
  }
  
  // Python project indicators
  const pythonIndicators = [
    "pyproject.toml",
    "requirements.txt",
    "setup.py",
    "Pipfile",
    "uv.lock",
    "setup.cfg",
    "tox.ini",
  ]
  
  // Check if this is a Python project
  const isPythonProject = () => {
    for (const indicator of pythonIndicators) {
      if (existsSync(join(directory, indicator))) {
        return true
      }
    }
    return false
  }
  
  // Get venv paths based on platform
  const getVenvPaths = () => {
    const venvDir = join(directory, ".venv")
    
    if (platform === "win32") {
      return {
        venvDir,
        pythonPath: join(venvDir, "Scripts", "python.exe"),
        activatePath: join(venvDir, "Scripts", "activate.bat"),
        binDir: join(venvDir, "Scripts"),
      }
    } else {
      // macOS and Linux
      return {
        venvDir,
        pythonPath: join(venvDir, "bin", "python"),
        activatePath: join(venvDir, "bin", "activate"),
        binDir: join(venvDir, "bin"),
      }
    }
  }
  
  // Check if venv exists and is valid
  const hasValidVenv = () => {
    const paths = getVenvPaths()
    return existsSync(paths.venvDir) && existsSync(paths.pythonPath)
  }
  
  // Activate the virtual environment by modifying PATH
  const activateVenv = () => {
    const paths = getVenvPaths()
    
    // Prepend venv bin directory to PATH
    const currentPath = process.env.PATH || ""
    const pathSeparator = platform === "win32" ? ";" : ":"
    
    // Check if already activated
    if (currentPath.includes(paths.binDir)) {
      return { alreadyActive: true, paths }
    }
    
    // Set environment variables
    process.env.PATH = `${paths.binDir}${pathSeparator}${currentPath}`
    process.env.VIRTUAL_ENV = paths.venvDir
    
    // Remove PYTHONHOME if set (can interfere with venv)
    delete process.env.PYTHONHOME
    
    return { alreadyActive: false, paths }
  }
  
  // Run activation on plugin load
  if (isPythonProject() && hasValidVenv()) {
    const result = activateVenv()
    if (!result.alreadyActive) {
      const dirName = directory.split('/').pop() || directory.split('\\').pop() || 'project'
      console.log(`[python-venv] Activated virtual environment: ${result.paths.venvDir}`)
      await sendNotification("OpenCode: Python venv", `Activated .venv in ${dirName}`)
    }
  }
  
  return {
    // Re-check on server connection (in case directory changes)
    event: async ({ event }) => {
      if (event.type === "server.connected") {
        if (isPythonProject() && hasValidVenv()) {
          const result = activateVenv()
          if (!result.alreadyActive) {
            const dirName = directory.split('/').pop() || directory.split('\\').pop() || 'project'
            console.log(`[python-venv] Activated virtual environment: ${result.paths.venvDir}`)
            await sendNotification("OpenCode: Python venv", `Activated .venv in ${dirName}`)
          }
        }
      }
    },
  }
}
