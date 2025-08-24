import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ioredis before importing redis module
const mockRedis = {
  get: vi.fn(),
  setex: vi.fn(),
  keys: vi.fn(),
  del: vi.fn(),
  info: vi.fn(),
  ping: vi.fn(),
  on: vi.fn() // Add event handlers for connection events
}

vi.mock('ioredis', () => ({
  Redis: vi.fn().mockImplementation(() => mockRedis)
}))

describe('Redis Cache', () => {
  let cache: typeof import('./redis.js').cache

  beforeEach(async () => {
    vi.clearAllMocks()
    // Dynamic import after mocking
    const redisModule = await import('./redis.js')
    cache = redisModule.cache
  })

  describe('cache.get', () => {
    it('should return null when cache miss', async () => {
      mockRedis.get.mockResolvedValue(null)

      const result = await cache.get('hello', 'formal', 'openai')

      expect(result).toBeNull()
      expect(mockRedis.get).toHaveBeenCalledWith('rewrite:hello:formal:openai')
    })

    it('should return cached result when cache hit', async () => {
      const cachedData = {
        original: 'hello',
        rewritten: 'Good day',
        style: 'formal',
        model: 'openai',
        timestamp: '2024-01-01T00:00:00.000Z'
      }

      mockRedis.get.mockResolvedValue(JSON.stringify(cachedData))

      const result = await cache.get('hello', 'formal', 'openai')

      expect(result).toEqual(cachedData)
      expect(mockRedis.get).toHaveBeenCalledWith('rewrite:hello:formal:openai')
    })

    it('should handle cache errors gracefully', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis error'))

      const result = await cache.get('hello', 'formal', 'openai')

      expect(result).toBeNull()
    })

    it('should sanitize text with colons in cache key', async () => {
      mockRedis.get.mockResolvedValue(null)

      await cache.get('hello:world', 'formal', 'openai')

      expect(mockRedis.get).toHaveBeenCalledWith('rewrite:hello\\:world:formal:openai')
    })

    it('should truncate long text in cache key', async () => {
      const longText = 'a'.repeat(200)
      const expectedTruncated = 'a'.repeat(100)
      mockRedis.get.mockResolvedValue(null)

      await cache.get(longText, 'formal', 'openai')

      expect(mockRedis.get).toHaveBeenCalledWith(`rewrite:${expectedTruncated}:formal:openai`)
    })
  })

  describe('cache.set', () => {
    it('should cache result with default TTL', async () => {
      mockRedis.setex.mockResolvedValue('OK')

      await cache.set('hello', 'formal', 'openai', 'Good day')

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'rewrite:hello:formal:openai',
        86400, // 24 hours
        expect.stringContaining('"original":"hello"')
      )

      const [, , jsonValue] = mockRedis.setex.mock.calls[0]
      const parsedValue = JSON.parse(jsonValue)
      expect(parsedValue).toEqual({
        original: 'hello',
        rewritten: 'Good day',
        style: 'formal',
        model: 'openai',
        timestamp: expect.any(String)
      })
    })

    it('should cache result with custom TTL', async () => {
      mockRedis.setex.mockResolvedValue('OK')

      await cache.set('hello', 'formal', 'openai', 'Good day', 3600)

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'rewrite:hello:formal:openai',
        3600,
        expect.any(String)
      )
    })

    it('should handle cache errors gracefully', async () => {
      mockRedis.setex.mockRejectedValue(new Error('Redis error'))

      // Should not throw
      await expect(cache.set('hello', 'formal', 'openai', 'Good day')).resolves.toBeUndefined()
    })
  })

  describe('cache.clear', () => {
    it('should clear all cache entries when no pattern provided', async () => {
      mockRedis.keys.mockResolvedValue(['rewrite:key1', 'rewrite:key2'])
      mockRedis.del.mockResolvedValue(2)

      const result = await cache.clear()

      expect(mockRedis.keys).toHaveBeenCalledWith('rewrite:*')
      expect(mockRedis.del).toHaveBeenCalledWith('rewrite:key1', 'rewrite:key2')
      expect(result).toBe(2)
    })

    it('should clear entries matching pattern', async () => {
      mockRedis.keys.mockResolvedValue(['rewrite:hello*'])
      mockRedis.del.mockResolvedValue(1)

      const result = await cache.clear('hello*')

      expect(mockRedis.keys).toHaveBeenCalledWith('rewrite:hello**')
      expect(result).toBe(1)
    })

    it('should return 0 when no keys found', async () => {
      mockRedis.keys.mockResolvedValue([])

      const result = await cache.clear()

      expect(result).toBe(0)
      expect(mockRedis.del).not.toHaveBeenCalled()
    })

    it('should handle errors gracefully', async () => {
      mockRedis.keys.mockRejectedValue(new Error('Redis error'))

      const result = await cache.clear()

      expect(result).toBe(0)
    })
  })

  describe('cache.getStats', () => {
    it('should return cache statistics', async () => {
      mockRedis.keys.mockResolvedValue(['rewrite:key1', 'rewrite:key2'])
      mockRedis.info.mockResolvedValue('used_memory:1048576\nother_info:value')

      const result = await cache.getStats()

      expect(result).toEqual({
        totalKeys: 2,
        memoryUsage: '1 MB'
      })
    })

    it('should handle memory info error gracefully', async () => {
      mockRedis.keys.mockResolvedValue(['rewrite:key1'])
      mockRedis.info.mockRejectedValue(new Error('Info error'))

      const result = await cache.getStats()

      expect(result).toEqual({
        totalKeys: 1,
        memoryUsage: 'Unknown'
      })
    })

    it('should handle complete failure gracefully', async () => {
      mockRedis.keys.mockRejectedValue(new Error('Redis error'))

      const result = await cache.getStats()

      expect(result).toEqual({
        totalKeys: 0,
        memoryUsage: 'Unknown'
      })
    })
  })
})
