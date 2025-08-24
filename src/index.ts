import 'dotenv/config'

import { serve } from '@hono/node-server'
import { Scalar } from '@scalar/hono-api-reference'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { openAPISpecs } from 'hono-openapi'
import { resolver } from 'hono-openapi/zod'
import { z } from 'zod'
import 'zod-openapi/extend'
import { healthRouter } from './routes/health.js'
import { redisRouter } from './routes/redis.js'
import { rewriteRouter } from './routes/rewrite.js'

const app = new Hono()

app.use('*', logger())


app.route('/', rewriteRouter)

app.route('/health', healthRouter)

app.get(
  '/openapi',
  openAPISpecs(app, {
    documentation: {
      info: {
        title: 'Rewrite Forge API',
        version: '1.0.0',
        description: 'API for rewriting text using AI models with different styles'
      },
      servers: [
        {
          url: 'http://localhost:3000',
          description: 'Development server'
        }
      ]
    },
    defaultOptions: {
      GET: {
        responses: {
          400: {
            description: 'Zod Error',
            content: {
              'application/json': {
                schema: resolver(
                  z
                    .object({
                      status: z.literal(400),
                      message: z.string()
                    })
                    .openapi({ ref: 'Bad Request' })
                )
              }
            }
          }
        }
      }
    }
  })
)

app.get('/', Scalar({ url: '/openapi' }))

app.route('/redis', redisRouter)

serve({
  fetch: app.fetch,
  port: 3000
}, (info) => {
  console.log(`Server is running on http://localhost:${info.port}`)
  console.log(`Redis URL: ${process.env.REDIS_URL || 'redis://localhost:6379'}`)
})
