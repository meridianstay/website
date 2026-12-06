// Guests asking owners questions, and owners answering.
//
// A thread belongs to one guest and one stay, not to a booking: the question that comes before a
// booking and the question that comes during it are the same conversation, and splitting them
// would leave a guest looking for an answer in two places.
//
// What keeps this from becoming a way around the commission: on the free plan the platform earns
// from bookings made here, and a thread is the obvious place to pass a phone number and arrange
// one privately. Contact details are therefore masked until there is a confirmed booking between
// the two — after which both sides have each other's details anyway and there is nothing to hide.

export type Party = 'guest' | 'host' | 'admin'

export interface Message {
  id: string
  from: Party
  authorName: string
  body: string
  createdAt: string
  /** True where contact details in this message were covered up before it was delivered. */
  masked: boolean
}

export interface ThreadSummary {
  id: string
  propertyId: number
  hostId: number
  guestId: number
  property: { title: string; slug: string; image: string }
  guestName: string
  hostName: string
  /** The opening words of the last message, for the list. */
  lastMessage: string
  lastAt: string
  lastFrom: Party
  /** How many the person reading this list has not seen. */
  unread: number
  /** Whether a confirmed booking exists between these two, which is what unmasks contact details. */
  booked: boolean
  createdAt: string
}

export interface Thread extends ThreadSummary {
  messages: Message[]
}

export const MESSAGE_LIMIT = 2000

/** One thread per guest per stay, named so it can be found without a search. */
export const threadId = (propertyId: number, guestId: number) => `p${propertyId}-g${guestId}`

/**
 * Covers up phone numbers, email addresses and UPI handles.
 *
 * Deliberately blunt: anything that reads like a way to be reached off the platform is replaced
 * rather than guessed at. It applies only until the two have a confirmed booking, and the sender
 * is told it happened rather than finding out when nobody rings.
 */
export function maskContacts(text: string): { body: string; masked: boolean } {
  let masked = false
  const hide = (what: string) => {
    masked = true
    return what
  }
  const body = text
    // Email addresses.
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, () => hide('[email hidden]'))
    // UPI handles: name@bank, with no dot after the @.
    .replace(/\b[\w.-]{2,}@[a-z]{2,}\b/gi, () => hide('[contact hidden]'))
    // Phone numbers, however they are spaced or punctuated, including +91 and 0 prefixes.
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (run) => (run.replace(/\D/g, '').length >= 8 ? hide('[number hidden]') : run))
    // Numbers spelled out to get past the above, e.g. "nine eight seven six".
    .replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|double|triple)\b(?:[\s,-]+\b(?:zero|one|two|three|four|five|six|seven|eight|nine|double|triple)\b){5,}/gi,
      () => hide('[number hidden]'))
  return { body, masked }
}

/** What a thread list shows as the last line: one line, trimmed. */
export const preview = (text: string, limit = 90) => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1)}…`
}
