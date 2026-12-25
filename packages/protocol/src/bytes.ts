/** A growing list of bytes. Numbers are stored as varints, so small ones take one byte. */
export class Writer {
  private buffer = new Uint8Array(256)
  private length = 0

  byte(value: number): this {
    if (this.length === this.buffer.length) {
      const bigger = new Uint8Array(this.buffer.length * 2)
      bigger.set(this.buffer)
      this.buffer = bigger
    }
    this.buffer[this.length++] = value
    return this
  }
  uint(value: number): this {
    let rest = value >>> 0
    while (rest > 127) { this.byte((rest & 127) | 128); rest >>>= 7 }
    return this.byte(rest)
  }
  /** Small negative numbers stay small too (zigzag). */
  int(value: number): this { return this.uint((value << 1) ^ (value >> 31)) }
  text(value: string): this {
    const bytes = new TextEncoder().encode(value)
    this.uint(bytes.length)
    for (const b of bytes) this.byte(b)
    return this
  }
  done(): Uint8Array<ArrayBuffer> { return this.buffer.slice(0, this.length) }
}

/** Reads the same format. Anything unexpected throws, and the caller drops the message. */
export class Reader {
  private at = 0
  constructor(private readonly data: Uint8Array) {}

  get left(): number { return this.data.length - this.at }
  byte(): number {
    if (this.at >= this.data.length) throw new Error('The message is too short')
    return this.data[this.at++]!
  }
  uint(): number {
    let value = 0
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.byte()
      value |= (b & 127) << shift
      if (b < 128) return value >>> 0
    }
    throw new Error('The number is too long')
  }
  int(): number {
    const v = this.uint()
    return (v >>> 1) ^ -(v & 1)
  }
  text(max: number): string {
    const length = this.uint()
    if (length > max || length > this.left) throw new Error('The text is too long')
    const value = new TextDecoder('utf-8', { fatal: true }).decode(this.data.subarray(this.at, this.at + length))
    this.at += length
    return value
  }
  end(): void { if (this.left) throw new Error('The message is too long') }
}
