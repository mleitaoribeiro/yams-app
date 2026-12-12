/** Minimal WebSocket stand-in: tests drive it with open(), message() and close(). */
export class FakeSocket {
  static instances: FakeSocket[] = []

  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  closed = false

  readonly url: string

  constructor(url: string) {
    this.url = url
    FakeSocket.instances.push(this)
  }

  static reset(): void {
    FakeSocket.instances = []
  }

  /** Simulates the server accepting the connection. */
  open(): void {
    this.onopen?.()
  }

  /** Simulates a text frame from the server. */
  message(data: string): void {
    this.onmessage?.({ data })
  }

  /** Called by the code under test (client-side close) or by tests (connection lost). */
  close(): void {
    this.closed = true
    this.onclose?.()
  }
}

export const makeFakeSocket = (url: string): WebSocket => new FakeSocket(url) as unknown as WebSocket
