export const NotificationPlugin = async ({ project, client, $, directory, worktree }) => {
  // Detect platform
  const platform = process.platform
  
  // Helper function to send cross-platform notifications
  const sendNotification = async (title, message) => {
    try {
      // Escape quotes and special characters for shell commands
      const escapeForShell = (str) => str.replace(/"/g, '\\"').replace(/`/g, '\\`').replace(/\$/g, '\\$')
      const safeTitle = escapeForShell(title)
      const safeMessage = escapeForShell(message)
      
      if (platform === 'darwin') {
        // macOS
        await $`osascript -e 'display notification "${safeMessage}" with title "${safeTitle}"'`
      } else if (platform === 'linux') {
        // Linux - try notify-send first (most common)
        try {
          await $`notify-send "${safeTitle}" "${safeMessage}"`
        } catch (e) {
          // Fallback to zenity if notify-send is not available
          try {
            await $`zenity --notification --text="${safeTitle}: ${safeMessage}"`
          } catch (e2) {
            // Silent fallback
          }
        }
      } else if (platform === 'win32') {
        // Windows - using PowerShell
        const psCommand = `[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; $notify = New-Object System.Windows.Forms.NotifyIcon; $notify.Icon = [System.Drawing.SystemIcons]::Information; $notify.Visible = $true; $notify.ShowBalloonTip(5000, '${safeTitle}', '${safeMessage}', [System.Windows.Forms.ToolTipIcon]::Info)`
        await $`powershell -Command "${psCommand}"`
      }
    } catch (error) {
      // Silent fail
    }
  }
  
  return {
    event: async ({ event }) => {
      // Send notification on session completion
      if (event.type === "session.idle") {
        const sessionID = event.properties.sessionID
        
        // Get session details
        const session = await client.session.get({ path: { id: sessionID } })
        const sessionName = session.title
        
        // Get directory name
        const dirName = directory.split('/').pop() || 'unknown'
        
        // Get git branch (if in a git repo)
        let branchName = ''
        if (project.vcs === 'git') {
          try {
            branchName = (await $`git rev-parse --abbrev-ref HEAD`.text()).trim()
          } catch (e) {
            // Not in a git repo or no branch
            branchName = ''
          }
        }
        
        // Create notification with context
        const title = `OpenCode: ${sessionName}`
        const message = `${dirName}${branchName ? ` (${branchName})` : ''} - Session completed!`
        
        await sendNotification(title, message)
      }
    },
  }
}
