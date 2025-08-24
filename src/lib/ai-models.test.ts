import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { StubAdapter, getLLMAdapter } from './ai-models.js'

const mockOpenAICreate = vi.fn()
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation((config) => {
    if (!config?.apiKey) {
      throw new Error('The OPENAI_API_KEY environment variable is missing or empty; either provide it, or instantiate the OpenAI client with an apiKey option, like new OpenAI({ apiKey: \'My API Key\' }).')
    }
    return {
      chat: {
        completions: {
          create: mockOpenAICreate
        }
      }
    }
  })
}))

const mockAnthropicCreate = vi.fn()
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: mockAnthropicCreate
    }
  }))
}))

describe('StubAdapter', () => {
  let stubAdapter: StubAdapter

  beforeEach(() => {
    stubAdapter = new StubAdapter()
  })

  it('should rewrite text in pirate style', async () => {
    const result = await stubAdapter.rewrite('Hello world', 'pirate')
    expect(result).toBe('[Pirate] Hello world [/Pirate]')
  })

  it('should rewrite text in haiku style', async () => {
    const result = await stubAdapter.rewrite('Beautiful sunset', 'haiku')
    expect(result).toBe('[Haiku] Beautiful sunset [/Haiku]')
  })

  it('should rewrite text in formal style', async () => {
    const result = await stubAdapter.rewrite('Hey there!', 'formal')
    expect(result).toBe('[Formal] Hey there! [/Formal]')
  })
})

describe('OpenAIAdapter', () => {
  let originalApiKey: string | undefined

  beforeEach(() => {
    originalApiKey = process.env.OPENAI_API_KEY
    vi.clearAllMocks()
  })

  afterEach(() => {
    if (originalApiKey !== undefined) {
      process.env.OPENAI_API_KEY = originalApiKey
    } else {
      delete process.env.OPENAI_API_KEY
    }
  })

  it('should throw error when API key is not configured', async () => {
    delete process.env.OPENAI_API_KEY

    const { OpenAIAdapter } = await import('./ai-models.js')

    expect(() => new OpenAIAdapter()).toThrow(
      'The OPENAI_API_KEY environment variable is missing or empty'
    )
  })

  it('should successfully rewrite text when API key is available', async () => {
    process.env.OPENAI_API_KEY = 'test-key'

    // Mock successful API response
    mockOpenAICreate.mockResolvedValue({
      choices: [{
        message: {
          content: 'Good day, sir! How do you fare today?'
        }
      }]
    })

    // Import fresh to get the adapter with API key
    const { OpenAIAdapter } = await import('./ai-models.js')
    const adapter = new OpenAIAdapter()

    const result = await adapter.rewrite('Hello, how are you?', 'formal')

    expect(result).toBe('Good day, sir! How do you fare today?')
    expect(mockOpenAICreate).toHaveBeenCalledWith({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Rewrite the following text in formal academic language:\n\nHello, how are you?' }],
      max_tokens: 500,
      temperature: 0.7
    })
  })

  it('should handle API errors gracefully', async () => {
    process.env.OPENAI_API_KEY = 'test-key'

    // Mock API error
    mockOpenAICreate.mockRejectedValue(new Error('API Error'))

    const { OpenAIAdapter } = await import('./ai-models.js')
    const adapter = new OpenAIAdapter()

    await expect(adapter.rewrite('Hello', 'formal')).rejects.toThrow(
      'Failed to rewrite text using OpenAI'
    )
  })

  it('should handle empty response gracefully', async () => {
    process.env.OPENAI_API_KEY = 'test-key'

    // Mock empty response
    mockOpenAICreate.mockResolvedValue({
      choices: []
    })

    const { OpenAIAdapter } = await import('./ai-models.js')
    const adapter = new OpenAIAdapter()

    const result = await adapter.rewrite('Hello', 'formal')

    // Should return original text when no response
    expect(result).toBe('Hello')
  })
})

describe('AnthropicAdapter', () => {
  let originalApiKey: string | undefined

  beforeEach(() => {
    originalApiKey = process.env.ANTHROPIC_API_KEY
    vi.clearAllMocks()
  })

  afterEach(() => {
    if (originalApiKey !== undefined) {
      process.env.ANTHROPIC_API_KEY = originalApiKey
    } else {
      delete process.env.ANTHROPIC_API_KEY
    }
  })

  it('should throw error when API key is not configured', async () => {
    delete process.env.ANTHROPIC_API_KEY

    // Import fresh to get the adapter without API key
    const { AnthropicAdapter } = await import('./ai-models.js')
    const adapter = new AnthropicAdapter()

    await expect(adapter.rewrite('Hello', 'formal')).rejects.toThrow(
      'ANTHROPIC_API_KEY not configured'
    )
  })

  it('should successfully rewrite text when API key is available', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'

    // Mock successful API response
    mockAnthropicCreate.mockResolvedValue({
      content: [{
        type: 'text',
        text: 'Greetings, I trust you are well this day.'
      }]
    })

    // Import fresh to get the adapter with API key
    const { AnthropicAdapter } = await import('./ai-models.js')
    const adapter = new AnthropicAdapter()

    const result = await adapter.rewrite('Hello, how are you?', 'formal')

    expect(result).toBe('Greetings, I trust you are well this day.')
    expect(mockAnthropicCreate).toHaveBeenCalledWith({
      model: 'claude-4-sonnet-20250514',
      max_tokens: 500,
      temperature: 0.7,
      messages: [{ role: 'user', content: 'Rewrite the following text in formal academic language:\n\nHello, how are you?' }]
    })
  })

  it('should handle API errors gracefully', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'

    // Mock API error
    mockAnthropicCreate.mockRejectedValue(new Error('API Error'))

    const { AnthropicAdapter } = await import('./ai-models.js')
    const adapter = new AnthropicAdapter()

    await expect(adapter.rewrite('Hello', 'formal')).rejects.toThrow(
      'Failed to rewrite text using Anthropic'
    )
  })

  it('should handle non-text response gracefully', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'

    // Mock response with non-text content
    mockAnthropicCreate.mockResolvedValue({
      content: [{
        type: 'image',
        data: 'some-image-data'
      }]
    })

    const { AnthropicAdapter } = await import('./ai-models.js')
    const adapter = new AnthropicAdapter()

    const result = await adapter.rewrite('Hello', 'formal')

    // Should return original text when no text response
    expect(result).toBe('Hello')
  })
})

describe('getLLMAdapter', () => {
  let originalOpenAIKey: string | undefined
  let originalAnthropicKey: string | undefined

  beforeEach(() => {
    originalOpenAIKey = process.env.OPENAI_API_KEY
    originalAnthropicKey = process.env.ANTHROPIC_API_KEY
  })

  afterEach(() => {
    if (originalOpenAIKey !== undefined) {
      process.env.OPENAI_API_KEY = originalOpenAIKey
    } else {
      delete process.env.OPENAI_API_KEY
    }

    if (originalAnthropicKey !== undefined) {
      process.env.ANTHROPIC_API_KEY = originalAnthropicKey
    } else {
      delete process.env.ANTHROPIC_API_KEY
    }
  })

  it('should return OpenAIAdapter when OpenAI key is available and provider is openai', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    delete process.env.ANTHROPIC_API_KEY

    const { getLLMAdapter, OpenAIAdapter } = await import('./ai-models.js')
    const adapter = getLLMAdapter('openai')
    expect(adapter).toBeInstanceOf(OpenAIAdapter)
  })

  it('should return AnthropicAdapter when Anthropic key is available and provider is anthropic', async () => {
    delete process.env.OPENAI_API_KEY
    process.env.ANTHROPIC_API_KEY = 'test-key'

    const { getLLMAdapter, AnthropicAdapter } = await import('./ai-models.js')
    const adapter = getLLMAdapter('anthropic')
    expect(adapter).toBeInstanceOf(AnthropicAdapter)
  })

  it('should return OpenAIAdapter when both keys are available and no provider specified', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    process.env.ANTHROPIC_API_KEY = 'test-key'

    const { getLLMAdapter, OpenAIAdapter } = await import('./ai-models.js')
    const adapter = getLLMAdapter()
    expect(adapter).toBeInstanceOf(OpenAIAdapter)
  })

  it('should return StubAdapter when no API keys are configured', () => {
    delete process.env.OPENAI_API_KEY
    delete process.env.ANTHROPIC_API_KEY

    const adapter = getLLMAdapter()
    expect(adapter).toBeInstanceOf(StubAdapter)
  })

  it('should return StubAdapter when requested provider key is not available', () => {
    delete process.env.OPENAI_API_KEY
    delete process.env.ANTHROPIC_API_KEY

    const adapter = getLLMAdapter('openai')
    expect(adapter).toBeInstanceOf(StubAdapter)
  })
})
