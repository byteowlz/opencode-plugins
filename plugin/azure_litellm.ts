import type { Plugin } from "@opencode-ai/plugin"

export const RemoveUnsupportedParams: Plugin = async () => {
  return {
    async "chat.params"({ provider, model }, output) {
      if (provider.info.id.includes("litellm") && model.id.includes("gpt-5")) {
        output.options["textVerbosity"] = undefined
      }
    }
  }
}
