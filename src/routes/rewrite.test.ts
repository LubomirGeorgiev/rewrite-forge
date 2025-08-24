import { Hono } from 'hono'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the dependencies
const mockCache = {
  get: vi.fn(),
  set: vi.fn(),
  clear: vi.fn(),
  getStats: vi.fn()
}

const mockLLMAdapter = {
  rewrite: vi.fn()
}

const mockGetLLMAdapter = vi.fn()

const mockRedis = {
  ping: vi.fn(),
  on: vi.fn()
}

vi.mock('../lib/redis.js', () => ({
  cache: mockCache,
  redis: mockRedis
}))

vi.mock('../lib/ai-models.js', () => ({
  getLLMAdapter: mockGetLLMAdapter
}))

describe('Rewrite Router', () => {
  let app: Hono
  let rewriteRouter: typeof import('./rewrite.js').rewriteRouter

  beforeEach(async () => {
    app = new Hono()
    vi.clearAllMocks()
    mockGetLLMAdapter.mockReturnValue(mockLLMAdapter)

    // Dynamic import after mocking
    const rewriteModule = await import('./rewrite.js')
    rewriteRouter = rewriteModule.rewriteRouter
    app.route('/', rewriteRouter)
  })

  describe('POST /v1/rewrite', () => {
    const validRequest = {
      text: 'Hello world',
      style: 'formal' as const,
      model: 'openai' as const
    }

    it('should rewrite text successfully with cache miss', async () => {
      mockCache.get.mockResolvedValue(null) // Cache miss
      mockLLMAdapter.rewrite.mockResolvedValue('Good day, world')
      mockCache.set.mockResolvedValue(undefined)

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest)
      })

      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json).toEqual({
        original: 'Hello world',
        rewritten: 'Good day, world',
        style: 'formal',
        timestamp: expect.any(String),
        cached: false
      })

      expect(mockCache.get).toHaveBeenCalledWith('Hello world', 'formal', 'openai')
      expect(mockLLMAdapter.rewrite).toHaveBeenCalledWith('Hello world', 'formal')
      expect(mockCache.set).toHaveBeenCalledWith('Hello world', 'formal', 'openai', 'Good day, world')
    })

    it('should return cached result when cache hit', async () => {
      const cachedResult = {
        original: 'Hello world',
        rewritten: 'Good day, world',
        style: 'formal',
        model: 'openai',
        timestamp: '2024-01-01T00:00:00.000Z'
      }

      mockCache.get.mockResolvedValue(cachedResult) // Cache hit

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest)
      })

      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json).toEqual({
        original: 'Hello world',
        rewritten: 'Good day, world',
        style: 'formal',
        timestamp: '2024-01-01T00:00:00.000Z',
        cached: true
      })

      expect(mockCache.get).toHaveBeenCalledWith('Hello world', 'formal', 'openai')
      expect(mockLLMAdapter.rewrite).not.toHaveBeenCalled()
      expect(mockCache.set).not.toHaveBeenCalled()
    })

    it('should use default style when not provided', async () => {
      mockCache.get.mockResolvedValue(null)
      mockLLMAdapter.rewrite.mockResolvedValue('Good day, world')

      const requestWithoutStyle = { text: 'Hello world' }

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestWithoutStyle)
      })

      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.style).toBe('formal')
      expect(mockCache.get).toHaveBeenCalledWith('Hello world', 'formal', 'openai')
      expect(mockLLMAdapter.rewrite).toHaveBeenCalledWith('Hello world', 'formal')
    })

    it('should use default model when not provided', async () => {
      mockCache.get.mockResolvedValue(null)
      mockLLMAdapter.rewrite.mockResolvedValue('Ahoy, world!')

      const requestWithoutModel = { text: 'Hello world', style: 'pirate' as const }

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestWithoutModel)
      })

      expect(res.status).toBe(200)
      expect(mockCache.get).toHaveBeenCalledWith('Hello world', 'pirate', 'openai')
      expect(mockGetLLMAdapter).toHaveBeenCalledWith(undefined)
    })

    it('should return 400 for invalid request body', async () => {
      const invalidRequest = { text: '' } // Empty text

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidRequest)
      })

      expect(res.status).toBe(400)
    })

    it('should return 400 for text too long', async () => {
      const longText = 'a'.repeat(5001)
      const invalidRequest = { text: longText }

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidRequest)
      })

      expect(res.status).toBe(400)
    })

    it('should return 400 for invalid style', async () => {
      const invalidRequest = { text: 'Hello world', style: 'invalid' }

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidRequest)
      })

      expect(res.status).toBe(400)
    })

    it('should return 503 when LLM service is not configured', async () => {
      mockCache.get.mockResolvedValue(null)
      mockLLMAdapter.rewrite.mockRejectedValue(new Error('OPENAI_API_KEY not configured'))

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest)
      })

      const json = await res.json()

      expect(res.status).toBe(503)
      expect(json).toEqual({
        error: 'OPENAI_API_KEY not configured'
      })
    })

    it('should return 500 for other errors', async () => {
      mockCache.get.mockResolvedValue(null)
      mockLLMAdapter.rewrite.mockRejectedValue(new Error('Network error'))

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest)
      })

      const json = await res.json()

      expect(res.status).toBe(500)
      expect(json).toEqual({
        error: 'Failed to rewrite text'
      })
    })

    it('should continue if cache set fails', async () => {
      mockCache.get.mockResolvedValue(null)
      mockLLMAdapter.rewrite.mockResolvedValue('Good day, world')
      mockCache.set.mockRejectedValue(new Error('Cache error'))

      const res = await app.request('/v1/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest)
      })

      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.rewritten).toBe('Good day, world')
    })
  })

  describe('GET /v1/cache/stats', () => {
    it('should return cache statistics', async () => {
      const mockStats = {
        totalKeys: 42,
        memoryUsage: '1.25 MB'
      }

      mockCache.getStats.mockResolvedValue(mockStats)

      const res = await app.request('/v1/cache/stats')
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json).toEqual(mockStats)
    })

    it('should handle cache stats error', async () => {
      mockCache.getStats.mockRejectedValue(new Error('Stats error'))

      const res = await app.request('/v1/cache/stats')
      const json = await res.json()

      expect(res.status).toBe(500)
      expect(json).toEqual({
        error: 'Failed to get cache statistics'
      })
    })
  })

  describe('DELETE /v1/cache/clear', () => {
    it('should clear cache successfully', async () => {
      mockCache.clear.mockResolvedValue(5)

      const res = await app.request('/v1/cache/clear', {
        method: 'DELETE'
      })
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json).toEqual({
        cleared: 5,
        message: 'Cache cleared successfully. Removed 5 entries.'
      })
    })

    it('should handle cache clear error', async () => {
      mockCache.clear.mockRejectedValue(new Error('Clear error'))

      const res = await app.request('/v1/cache/clear', {
        method: 'DELETE'
      })
      const json = await res.json()

      expect(res.status).toBe(500)
      expect(json).toEqual({
        error: 'Failed to clear cache'
      })
    })
  })
})
