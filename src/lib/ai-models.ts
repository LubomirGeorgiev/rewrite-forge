import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

export type RewriteStyle = 'pirate' | 'haiku' | 'formal'

export interface ModelInfo {
  id: string
  name: string
  provider: 'openai' | 'anthropic'
  description: string
}


const STYLE_PROMPTS = {
  pirate: 'Rewrite the following text in pirate speak:',
  haiku: 'Rewrite the following text as a haiku (5-7-5 syllable structure):',
  formal: 'Rewrite the following text in formal academic language:'
} as const

export interface LLMAdapter {
  rewrite(text: string, style: RewriteStyle): Promise<string>
}


export class OpenAIAdapter implements LLMAdapter {
  private client: OpenAI

  constructor() {
    this.client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    })
  }

  async rewrite(text: string, style: RewriteStyle): Promise<string> {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY not configured')
    }

    const prompt = `${STYLE_PROMPTS[style]}\n\n${text}`

    try {
      const response = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
        temperature: 0.7,
      })

      return response.choices[0]?.message?.content?.trim() || text
    } catch (error) {
      console.error('OpenAI API error:', error)
      throw new Error('Failed to rewrite text using OpenAI')
    }
  }
}


export class AnthropicAdapter implements LLMAdapter {
  private client: Anthropic

  constructor() {
    this.client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    })
  }

  async rewrite(text: string, style: RewriteStyle): Promise<string> {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY not configured')
    }

    const prompt = `${STYLE_PROMPTS[style]}\n\n${text}`

    try {
      const response = await this.client.messages.create({
        model: 'claude-4-sonnet-20250514',
        max_tokens: 500,
        temperature: 0.7,
        messages: [{ role: 'user', content: prompt }],
      })

      return response.content[0]?.type === 'text'
        ? response.content[0].text.trim()
        : text
    } catch (error) {
      console.error('Anthropic API error:', error)
      throw new Error('Failed to rewrite text using Anthropic')
    }
  }
}

export class StubAdapter implements LLMAdapter {
  async rewrite(text: string, style: RewriteStyle): Promise<string> {
    const styleWrappers = {
      pirate: ['[Pirate] ', ' [/Pirate]'],
      haiku: ['[Haiku] ', ' [/Haiku]'],
      formal: ['[Formal] ', ' [/Formal]']
    }

    const [prefix, suffix] = styleWrappers[style]
    return `${prefix}${text}${suffix}`
  }
}

export function getLLMAdapter(provider?: 'openai' | 'anthropic'): LLMAdapter {
  if ((provider === 'openai' || !provider) && process.env.OPENAI_API_KEY) {
    return new OpenAIAdapter()
  }

  if ((provider === 'anthropic' || !provider) && process.env.ANTHROPIC_API_KEY) {
    return new AnthropicAdapter()
  }

  return new StubAdapter()
}
