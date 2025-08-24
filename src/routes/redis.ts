import { Hono } from 'hono'
import { redis } from '../lib/redis.js'

const redisRouter = new Hono()

redisRouter.get('/ping', async (c) => {
  try {
    const result = await redis.ping()
    return c.json({ pong: result })
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    return c.json({ error: 'Redis connection failed', details: errorMessage }, 500)
  }
})

redisRouter.get('/set/:key/:value', async (c) => {
  try {
    const { key, value } = c.req.param()
    await redis.set(key, value)
    return c.json({ message: `Set ${key} to ${value}` })
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    return c.json({ error: 'Failed to set key', details: errorMessage }, 500)
  }
})

redisRouter.get('/get/:key', async (c) => {
  try {
    const { key } = c.req.param()
    const value = await redis.get(key)
    return c.json({ key, value: value || null })
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    return c.json({ error: 'Failed to get key', details: errorMessage }, 500)
  }
})

redisRouter.get('/info', async (c) => {
  try {
    const info = await redis.info()
    return c.json({ redis_info: info })
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    return c.json({ error: 'Failed to get Redis info', details: errorMessage }, 500)
  }
})

export { redisRouter, redis }
