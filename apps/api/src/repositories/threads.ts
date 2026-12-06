import { MESSAGE_LIMIT, preview, threadId, type Message, type Party, type ThreadSummary } from '@meridian/shared'
import { FieldValue } from 'firebase-admin/firestore'
import { C, all, col, nextId, nowISO } from '../store/db'

// Collections: messageThreads/{id}, with messageThreads/{id}/messages/{id} underneath.
//
// The unread counts are kept on the thread and moved by increments, so two messages arriving at
// once cannot lose one between them. They are counted per side, because each side clears their
// own by opening the thread.

export interface ThreadDoc extends Omit<ThreadSummary, 'unread'> {
  unreadForGuest: number
  unreadForHost: number
}

const messages = (id: string) => col(C.threads).doc(id).collection('messages')

export const threadsRepo = {
  async find(id: string): Promise<ThreadDoc | null> {
    const snap = await col(C.threads).doc(id).get()
    return snap.exists ? (snap.data() as ThreadDoc) : null
  },

  /** Every thread one person is part of, most recently spoken in first. */
  async forParty(field: 'guestId' | 'hostId', userId: number): Promise<ThreadDoc[]> {
    const rows = await all<ThreadDoc>(col(C.threads).where(field, '==', userId))
    return rows.sort((a, b) => b.lastAt.localeCompare(a.lastAt))
  },

  /** For the control centre, which oversees rather than takes part. */
  async all(): Promise<ThreadDoc[]> {
    return (await all<ThreadDoc>(col(C.threads))).sort((a, b) => b.lastAt.localeCompare(a.lastAt))
  },

  async messages(id: string): Promise<Message[]> {
    const rows = await all<Message>(messages(id))
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-MESSAGE_LIMIT)
  },

  /** Starts a thread, or leaves the one already there alone. */
  async open(seed: Omit<ThreadDoc, 'lastMessage' | 'lastAt' | 'lastFrom' | 'unreadForGuest' | 'unreadForHost' | 'createdAt' | 'id'>): Promise<ThreadDoc> {
    const id = threadId(seed.propertyId, seed.guestId)
    const existing = await this.find(id)
    if (existing) return existing
    const now = nowISO()
    const doc: ThreadDoc = {
      ...seed, id, lastMessage: '', lastAt: now, lastFrom: 'guest',
      unreadForGuest: 0, unreadForHost: 0, createdAt: now,
    }
    await col(C.threads).doc(id).set(doc)
    return doc
  },

  /** Adds a message and moves the thread to the top, in one go. */
  async add(id: string, from: Party, authorName: string, body: string, masked: boolean): Promise<Message> {
    const message: Message = {
      id: String(await nextId('messages')),
      from, authorName, body, masked, createdAt: nowISO(),
    }
    await messages(id).doc(message.id).set(message)
    await col(C.threads).doc(id).set({
      lastMessage: preview(body),
      lastAt: message.createdAt,
      lastFrom: from,
      // The side that did not write it has one more to read. An admin writing does not make the
      // conversation unread for either of them.
      ...(from === 'guest' ? { unreadForHost: FieldValue.increment(1) } : {}),
      ...(from === 'host' ? { unreadForGuest: FieldValue.increment(1) } : {}),
    }, { merge: true })
    return message
  },

  /** Clears one side's count, which is what opening a thread does. */
  async markRead(id: string, who: 'guest' | 'host') {
    await col(C.threads).doc(id).set(
      who === 'guest' ? { unreadForGuest: 0 } : { unreadForHost: 0 },
      { merge: true },
    )
  },

  /** Whether a confirmed booking has since appeared, which unmasks contact details. */
  async setBooked(id: string) {
    await col(C.threads).doc(id).set({ booked: true }, { merge: true })
  },
}
