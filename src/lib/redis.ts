import { Redis } from 'ioredis'

// Initialize Redis connection
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379')

// Handle Redis connection events
redis.on('connect', () => {
  console.info('Connected to Redis')
})

redis.on('error', (err: Error) => {
  console.error('Redis connection error:', err)
})

redis.on('ready', async () => {
  console.info('Redis is ready to receive commands')
})

// Cache configuration
const CACHE_PREFIX = 'rewrite:'
const DEFAULT_TTL = 60 * 60 * 24 // 24 hours in seconds

// Helper function to generate cache key
function generateCacheKey(text: string, style: string, model: string): string {
  // Escape colons in text to avoid key conflicts and truncate if too long
  const sanitizedText = text.replace(/:/g, '\\:').substring(0, 100)
  return `${CACHE_PREFIX}${sanitizedText}:${style}:${model}`
}

interface CachedRewriteResult {
  original: string
  rewritten: string
  style: string
  model: string
  timestamp: string
}

export const cache = {
  async get(text: string, style: string, model: string): Promise<CachedRewriteResult | null> {
    try {
      const key = generateCacheKey(text, style, model)
      const cached = await redis.get(key)

      if (!cached) {
        console.info(`Cache miss for key: ${key}`)
        return null
      }

      console.info(`Cache hit for key: ${key}`)
      return JSON.parse(cached) as CachedRewriteResult
    } catch (error) {
      console.error('Cache get error:', error)
      return null
    }
  },

  async set(
    text: string,
    style: string,
    model: string,
    rewritten: string,
    ttl: number = DEFAULT_TTL
  ): Promise<void> {
    try {
      const key = generateCacheKey(text, style, model)
      const value: CachedRewriteResult = {
        original: text,
        rewritten,
        style,
        model,
        timestamp: new Date().toISOString()
      }

      await redis.setex(key, ttl, JSON.stringify(value))
      console.info(`Cached result for key: ${key} with TTL: ${ttl}s`)
    } catch (error) {
      console.error('Cache set error:', error)
    }
  },

  async clear(pattern?: string): Promise<number> {
    try {
      const searchPattern = pattern ? `${CACHE_PREFIX}${pattern}*` : `${CACHE_PREFIX}*`
      const keys = await redis.keys(searchPattern)

      if (keys.length === 0) {
        return 0
      }

      const deleted = await redis.del(...keys)
      console.info(`Cleared ${deleted} cache entries matching pattern: ${searchPattern}`)
      return deleted
    } catch (error) {
      console.error('Cache clear error:', error)
      return 0
    }
  },

  async getStats(): Promise<{ totalKeys: number; memoryUsage: string }> {
    try {
      const keys = await redis.keys(`${CACHE_PREFIX}*`)

      let memoryUsage = 'Unknown'
      try {
        const memInfo = await redis.info('memory')
        const memoryMatch = /used_memory:(\d+)/.exec(memInfo)
        if (memoryMatch) {
          const memoryBytes = parseInt(memoryMatch[1])
          memoryUsage = `${Math.round(memoryBytes / 1024 / 1024 * 100) / 100} MB`
        }
      } catch (memError) {
        console.warn('Could not get memory usage:', memError)
      }

      return {
        totalKeys: keys.length,
        memoryUsage
      }
    } catch (error) {
      console.error('Cache stats error:', error)
      return { totalKeys: 0, memoryUsage: 'Unknown' }
    }
  }
}

export { redis }
