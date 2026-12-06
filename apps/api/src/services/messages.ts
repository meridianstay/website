import {
  MESSAGE_LIMIT, maskContacts, threadId,
  type Me, type Message, type Party, type Thread, type ThreadSummary,
} from '@meridian/shared'
import { propertiesRepo, threadsRepo, usersRepo, type ThreadDoc } from '../repositories'
import { bookingService } from './bookings'
import { notifyService } from './notify'
import { siteOrigin } from '../http/origin'
import { AppError, notFound } from '../http/errors'
import { collect, str } from '../http/validate'

// Who may say what to whom.
//
// A thread has exactly two people in it — the guest and the owner of that stay — and your own team,
// who can read every thread but are never counted as unread for either side. Nobody else can see
// one, and a guest cannot open a thread about a stay that is not live.

const asSummary = (t: ThreadDoc, who: Party): ThreadSummary => ({
  id: t.id,
  propertyId: t.propertyId,
  hostId: t.hostId,
  guestId: t.guestId,
  property: t.property,
  guestName: t.guestName,
  hostName: t.hostName,
  lastMessage: t.lastMessage,
  lastAt: t.lastAt,
  lastFrom: t.lastFrom,
  unread: who === 'guest' ? t.unreadForGuest : who === 'host' ? t.unreadForHost : 0,
  booked: t.booked,
  createdAt: t.createdAt,
})

/** Which side of a thread this person is, or nothing if it is none of their business. */
function sideOf(thread: ThreadDoc, user: Me): Party | null {
  if (user.role === 'admin') return 'admin'
  if (thread.guestId === user.id) return 'guest'
  if (thread.hostId === user.id) return 'host'
  return null
}

export const messageService = {
  /** Every conversation this person is part of. */
  async mine(user: Me): Promise<{ threads: ThreadSummary[]; unread: number }> {
    const [asGuest, asHost] = await Promise.all([
      threadsRepo.forParty('guestId', user.id),
      threadsRepo.forParty('hostId', user.id),
    ])
    const threads = [
      ...asGuest.map((t) => asSummary(t, 'guest')),
      ...asHost.map((t) => asSummary(t, 'host')),
    ].sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    return { threads, unread: threads.reduce((sum, t) => sum + t.unread, 0) }
  },

  /** One conversation, which counts as read by whoever opened it. */
  async read(user: Me, id: string): Promise<Thread> {
    const thread = await threadsRepo.find(id)
    if (!thread) throw notFound('conversation')
    const side = sideOf(thread, user)
    if (!side) throw new AppError(403, 'That conversation isn’t yours.')

    const messages = await threadsRepo.messages(id)
    // Your team reading a thread does not clear it for the two people actually in it.
    if (side !== 'admin') await threadsRepo.markRead(id, side)
    return { ...asSummary(thread, side), unread: 0, messages }
  },

  /**
   * Sends a message, starting the conversation if this is the first one. A guest writes to a stay;
   * an owner and your team write to a thread that already exists.
   */
  async send(user: Me, args: { propertyId?: number; threadId?: string; body: string }): Promise<Thread> {
    const body = str(args.body).trim().slice(0, MESSAGE_LIMIT)
    collect({ body: body ? null : 'Write something first.' })

    const thread = args.threadId
      ? await threadsRepo.find(args.threadId)
      : await this.openFor(user, Number(args.propertyId))
    if (!thread) throw notFound('conversation')

    const side = sideOf(thread, user)
    if (!side) throw new AppError(403, 'That conversation isn’t yours.')

    // A confirmed booking may have appeared since the thread was opened.
    const booked = thread.booked || (await bookingService.hasPaidBooking(thread.propertyId, thread.guestId))
    if (booked && !thread.booked) await threadsRepo.setBooked(thread.id)

    // Until the two have a booking between them, a way to be reached off the platform is covered
    // up. After it they have each other's details anyway, so there is nothing left to protect.
    const { body: text, masked } = booked ? { body, masked: false } : maskContacts(body)
    await threadsRepo.add(thread.id, side, user.name, text, masked)

    await this.tellTheOther(thread, side, text)
    return this.read(user, thread.id)
  },

  /** Opens the thread between this guest and a stay, checking they may write to it at all. */
  async openFor(user: Me, propertyId: number): Promise<ThreadDoc> {
    const property = await propertiesRepo.get(propertyId)
    if (!property || property.status !== 'Approved') throw notFound('stay')
    if (property.hostId === user.id) throw new AppError(400, 'This is your own stay — there is nobody to write to.')

    const host = await usersRepo.findById(property.hostId)
    return threadsRepo.open({
      propertyId,
      hostId: property.hostId,
      guestId: user.id,
      property: { title: property.title, slug: property.slug, image: property.coverImageUrl },
      guestName: user.name,
      hostName: host?.name ?? 'the owner',
      booked: await bookingService.hasPaidBooking(propertyId, user.id),
    })
  },

  /** Tells whoever did not write it. Never throws: a message is sent whether or not the mail is. */
  async tellTheOther(thread: ThreadDoc, from: Party, body: string) {
    if (from === 'admin') return
    const toId = from === 'guest' ? thread.hostId : thread.guestId
    const to = await usersRepo.findById(toId)
    if (!to) return
    await notifyService.send('message.received', { name: to.name, email: to.email, phone: to.phone }, {
      from: from === 'guest' ? thread.guestName : thread.hostName,
      property: thread.property.title,
      message: body.slice(0, 300),
      link: `${siteOrigin()}${from === 'guest' ? '/host/messages' : '/account/messages'}`,
    })
  },

  /** What the control centre sees: every conversation, newest first. */
  async forAdmin(): Promise<ThreadSummary[]> {
    return (await threadsRepo.all()).map((t) => asSummary(t, 'admin'))
  },

  /** Used by the booking flow: a booking confirmed here unmasks the conversation. */
  async markBooked(propertyId: number, guestId: number) {
    const id = threadId(propertyId, guestId)
    if (await threadsRepo.find(id)) await threadsRepo.setBooked(id)
  },
}

export type { Message }
