import { Hono } from 'hono'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the redis module
const mockRedis = {
  ping: vi.fn(),
  on: vi.fn() // Add event handlers
}

vi.mock('../lib/redis.js', () => ({
  redis: mockRedis
}))

describe('Health Router', () => {
  let app: Hono
  let healthRouter: typeof import('./health.js').healthRouter

  beforeEach(async () => {
    app = new Hono()
    vi.clearAllMocks()

    // Dynamic import after mocking
    const healthModule = await import('./health.js')
    healthRouter = healthModule.healthRouter
    app.route('/health', healthRouter)
  })

  describe('GET /health', () => {
    it('should return 200 when Redis is healthy', async () => {
      mockRedis.ping.mockResolvedValue('PONG')

      const res = await app.request('/health')
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json).toEqual({
        status: 'ok',
        timestamp: expect.any(String),
        services: {
          redis: {
            status: 'connected',
            ping: 'PONG'
          }
        }
      })

      // Verify timestamp is a valid ISO date
      expect(new Date(json.timestamp).toISOString()).toBe(json.timestamp)
    })

    it('should return 503 when Redis is unhealthy', async () => {
      mockRedis.ping.mockRejectedValue(new Error('Connection refused'))

      const res = await app.request('/health')
      const json = await res.json()

      expect(res.status).toBe(503)
      expect(json).toEqual({
        status: 'degraded',
        timestamp: expect.any(String),
        services: {
          redis: {
            status: 'disconnected',
            error: 'Connection refused'
          }
        }
      })

      // Verify timestamp is a valid ISO date
      expect(new Date(json.timestamp).toISOString()).toBe(json.timestamp)
    })

    it('should handle different Redis error types', async () => {
      mockRedis.ping.mockRejectedValue(new Error('Timeout'))

      const res = await app.request('/health')
      const json = await res.json()

      expect(res.status).toBe(503)
      expect(json.services.redis.error).toBe('Timeout')
    })

    it('should handle non-Error exceptions', async () => {
      mockRedis.ping.mockRejectedValue('String error')

      const res = await app.request('/health')
      const json = await res.json()

      expect(res.status).toBe(503)
      expect(json.services.redis.error).toBe('String error')
    })
  })
})
