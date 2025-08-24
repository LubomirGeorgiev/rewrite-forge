import { Redis } from 'ioredis'
import request from 'supertest'
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'

/**
 * Integration tests for the rewrite router.
 *
 * These tests require:
 * 1. Redis running on localhost:6379
 * 2. The application server running on localhost:3000
 *
 * Use `pnpm test:integration` to automatically start both services.
 */

// Create a test Redis instance
const testRedis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379')

// Base URL for the running application
const BASE_URL = 'http://localhost:3000'

describe('Rewrite Router Integration Tests', () => {
  beforeAll(async () => {
    // Clear redis cache
    await request(BASE_URL)
      .delete('/v1/cache/clear')
      .expect(200)

    // Wait for Redis connection
    await new Promise((resolve) => {
      if (testRedis.status === 'ready') {
        resolve(true)
      } else {
        testRedis.once('ready', resolve)
      }
    })
  })

  afterAll(async () => {
    // Clear redis cache
    await request(BASE_URL)
      .delete('/v1/cache/clear')
      .expect(200)

    // Clean up Redis connection
    await testRedis.quit()
  })

  beforeEach(async () => {
    // Clear test cache before each test
    await testRedis.flushdb()
  })

  describe('Complete rewrite flow with caching', () => {
    it('should handle full rewrite workflow: cache miss -> LLM call -> cache hit', async () => {
      const requestBody = {
        text: 'Hello world, this is a test message',
        style: 'formal',
        model: 'openai'
      }

      // First request - should be a cache miss and use StubAdapter
      const response1 = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(requestBody)
        .expect(200)

      expect(response1.body).toMatchObject({
        original: requestBody.text,
        rewritten: expect.any(String),
        style: 'formal',
        timestamp: expect.any(String),
        cached: false
      })

      // Verify the rewritten text is different from original
      expect(response1.body.rewritten).not.toBe(requestBody.text)
      expect(response1.body.rewritten.length).toBeGreaterThan(0)

      // Verify the response was cached
      const cacheKey = `rewrite:${requestBody.text.substring(0, 100)}:${requestBody.style}:${requestBody.model}`
      const cachedValue = await testRedis.get(cacheKey)
      expect(cachedValue).toBeTruthy()

      // Second request - should be a cache hit
      const response2 = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(requestBody)
        .expect(200)

      expect(response2.body).toMatchObject({
        original: requestBody.text,
        rewritten: expect.any(String),
        style: 'formal',
        timestamp: expect.any(String),
        cached: true
      })

      // Verify both responses have the same rewritten content but different cached flags
      expect(response1.body.rewritten).toBe(response2.body.rewritten)
      expect(response1.body.cached).toBe(false)
      expect(response2.body.cached).toBe(true)
    })

    it('should handle different styles independently in cache', async () => {
      const baseText = 'Testing different cache keys'

      // Test with different styles
      const formalRequest = { text: baseText, style: 'formal', model: 'openai' }
      const pirateRequest = { text: baseText, style: 'pirate', model: 'openai' }

      const formalResponse = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(formalRequest)
        .expect(200)

      const pirateResponse = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(pirateRequest)
        .expect(200)

      // Verify different styles produce different outputs
      expect(formalResponse.body.rewritten).toBeTruthy()
      expect(pirateResponse.body.rewritten).toBeTruthy()
      expect(formalResponse.body.rewritten).not.toBe(pirateResponse.body.rewritten)
      expect(formalResponse.body.style).toBe('formal')
      expect(pirateResponse.body.style).toBe('pirate')

      // Test with different style using same model
      const haikuRequest = { text: baseText, style: 'haiku', model: 'openai' }

      const haikuResponse = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(haikuRequest)
        .expect(200)

      // Should be a cache miss since it's a different style
      expect(haikuResponse.body.cached).toBe(false)
      expect(haikuResponse.body.style).toBe('haiku')
      expect(haikuResponse.body.rewritten).toBeTruthy()
      expect(haikuResponse.body.rewritten).not.toBe(formalResponse.body.rewritten)
      expect(haikuResponse.body.rewritten).not.toBe(pirateResponse.body.rewritten)

      // Verify cache contains entries for both combinations
      const stats = await request(BASE_URL)
        .get('/v1/cache/stats')
        .expect(200)

      expect(stats.body.totalKeys).toBeGreaterThanOrEqual(3) // At least 3 different cache entries
    })
  })

  describe('Cache management endpoints integration', () => {
    it('should provide accurate cache statistics and support cache clearing', async () => {
      // Initially cache should be empty
      const initialStats = await request(BASE_URL)
        .get('/v1/cache/stats')
        .expect(200)

      expect(initialStats.body).toMatchObject({
        totalKeys: 0,
        memoryUsage: expect.any(String)
      })

      // Add some entries to cache
      const requests = [
        { text: 'First message', style: 'formal', model: 'openai' },
        { text: 'Second message', style: 'pirate', model: 'openai' },
        { text: 'Third message', style: 'haiku', model: 'openai' }
      ]

      for (const req of requests) {
        const response = await request(BASE_URL)
          .post('/v1/rewrite')
          .send(req)

        if (response.status !== 200) {
          console.error('Request failed:', req, 'Response:', response.body)
        }
        expect(response.status).toBe(200)
      }

      // Check stats after adding entries
      const midStats = await request(BASE_URL)
        .get('/v1/cache/stats')
        .expect(200)

      expect(midStats.body.totalKeys).toBe(3)
      expect(midStats.body.memoryUsage).toMatch(/^\d+(\.\d+)? MB$/)

      // Clear cache
      const clearResponse = await request(BASE_URL)
        .delete('/v1/cache/clear')
        .expect(200)

      expect(clearResponse.body).toMatchObject({
        cleared: 3,
        message: 'Cache cleared successfully. Removed 3 entries.'
      })

      // Verify cache is empty after clearing
      const finalStats = await request(BASE_URL)
        .get('/v1/cache/stats')
        .expect(200)

      expect(finalStats.body.totalKeys).toBe(0)

      // Verify that previously cached requests now result in cache misses
      const recheckResponse = await request(BASE_URL)
        .post('/v1/rewrite')
        .send(requests[0])
        .expect(200)

      expect(recheckResponse.body.cached).toBe(false)
    })
  })
})
