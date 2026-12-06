import { Hono } from 'hono'
import { messageService } from '../services/messages'
import { body, currentUser, requireRole, requireUser, type AppEnv } from '../http/auth'
import { rateLimit } from '../http/rateLimit'

// Guests writing to owners and owners writing back. Who may read or write a conversation is
// decided in the service from the session, never from anything the request carries.

export const messageRoutes = new Hono<AppEnv>()
messageRoutes.use('/messages', requireUser)
messageRoutes.use('/messages/*', requireUser)

messageRoutes.get('/messages', async (c) => c.json(await messageService.mine(currentUser(c))))

messageRoutes.get('/messages/:id', async (c) =>
  c.json({ thread: await messageService.read(currentUser(c), c.req.param('id')) }))

/** Starts a conversation about a stay, or adds to one. Rate limited: a message box invites a flood. */
messageRoutes.post('/messages', rateLimit('messages', 60), async (c) => {
  const b = await body(c)
  return c.json({
    thread: await messageService.send(currentUser(c), {
      propertyId: b.propertyId === undefined ? undefined : Number(b.propertyId),
      threadId: typeof b.threadId === 'string' ? b.threadId : undefined,
      body: String(b.body ?? ''),
    }),
  }, 201)
})

/** Your team can read every conversation, and answer in one when they need to. */
messageRoutes.get('/admin/conversations', requireRole('admin'), async (c) =>
  c.json({ threads: await messageService.forAdmin() }))
