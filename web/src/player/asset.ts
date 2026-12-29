/** Reads the files described in docs/FORMAT.md. */

export type Sex = 'male' | 'female'
export type Vec3 = [number, number, number]

export interface Framing {
  center: Vec3
  from: Vec3
  height: number
  width: number
  radius?: number
}

export interface Header {
  layout: Record<string, [offset: number, bytes: number]>
  counts: number[]
  colors: number[]
}

export interface ClipHeader extends Header {
  version?: number
  rig: string
  rigHash: string
  fps: number
  steps: number[][]
  paths: Record<string, string>
  offsets?: string[]
  timings?: Record<string, string>
  overheadSwitch?: string
  prop?: string
  propJoints?: string[]
  stationary?: string
  /** Machines that stand still: name, position, and turn as a quaternion. */
  pieces?: [string, number, number, number, number, number, number, number][]
  /** Machine parts that move as they are. Their places are in the section `<path>Rigid`. */
  rigid?: string[]
  parts?: number[][]
  /** Height of a water surface. */
  water?: number
  shadows?: [number, number, number, number][]
  bounds?: [Vec3, Vec3]
  camera: Framing
  guides?: Record<string, Framing>
}

export interface RigHeader extends Header {
  version?: number
  height?: number
  anchors?: Record<string, Vec3>
  gripAxes?: Record<'L' | 'R', [Vec3, Vec3, Vec3]>
  joints: string[]
}

type Numbers = Float32Array | Uint16Array | Uint8Array
type Maker<T extends Numbers> = {
  new (buffer: ArrayBuffer, offset: number, length: number): T
  BYTES_PER_ELEMENT: number
}

export class Asset<H extends Header = Header> {
  constructor(
    readonly header: H,
    private readonly bytes: ArrayBuffer,
    private readonly start = 0,
  ) {}

  has(key: string) {
    return key in this.header.layout
  }

  array<T extends Numbers>(key: string, Type: Maker<T>): T {
    const span = this.header.layout[key]
    if (!span) throw new Error(`Missing section "${key}"`)
    const [offset, size] = span
    const from = this.start + offset
    if (
      !Number.isInteger(offset) ||
      !Number.isInteger(size) ||
      offset < 0 ||
      size < 0 ||
      from + size > this.bytes.byteLength ||
      size % Type.BYTES_PER_ELEMENT ||
      from % Type.BYTES_PER_ELEMENT
    ) {
      throw new Error(`Damaged section "${key}"`)
    }
    return new Type(this.bytes, from, size / Type.BYTES_PER_ELEMENT)
  }

  floats(key: string) {
    return this.array(key, Float32Array)
  }

  async sha256() {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null
    const digest = await crypto.subtle.digest('SHA-256', this.bytes)
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  }
}

/** A clip is one file: "TTF1", the payload offset, a JSON header, the payload. */
export function readClip(bytes: ArrayBuffer): Asset<ClipHeader> {
  const view = new DataView(bytes)
  if (bytes.byteLength < 16 || view.getUint32(0) !== 0x54544631) throw new Error('Not a TTF1 clip')
  const start = view.getUint32(4, true)
  if (start < 16 || start % 16 || start >= bytes.byteLength) throw new Error('Damaged TTF1 clip')
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, start - 8))) as ClipHeader
  if (
    !Array.isArray(header.counts) ||
    !Array.isArray(header.colors) ||
    header.counts.length !== header.colors.length ||
    !(header.fps > 0)
  ) {
    throw new Error('Damaged TTF1 header')
  }
  return new Asset(header, bytes, start)
}

function safeName(name: string) {
  if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error(`Invalid asset name "${name}"`)
  }
  return name
}

async function get(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  return response
}

/** Fetches clips, and keeps the rigs and equipment that many clips share. */
export class Library {
  private static readonly MAX_EQUIPMENT = 128
  private readonly shared = new Map<string, Promise<Asset>>()
  private readonly rigHashes = new Map<string, Promise<string | null>>()

  constructor(readonly base: string) {}

  clear() {
    this.shared.clear()
    this.rigHashes.clear()
  }

  async clip(id: string, sex: Sex, signal?: AbortSignal) {
    return readClip(await (await get(`${this.base}/clips/${safeName(id)}-${sex}.bin`, signal)).arrayBuffer())
  }

  async rig(name: string, expectedHash?: string) {
    const safe = safeName(name)
    const asset = await (this.pair('rigs', safe) as Promise<Asset<RigHeader>>)
    if (expectedHash) {
      let hashPromise = this.rigHashes.get(safe)
      if (!hashPromise) {
        hashPromise = asset.sha256()
        hashPromise.catch(() => this.rigHashes.delete(safe))
        this.rigHashes.set(safe, hashPromise)
      }
      const actual = await hashPromise
      if (actual && actual !== expectedHash) {
        throw new Error(`Rig "${name}" hash mismatch`)
      }
    }
    return asset
  }

  equipment(name: string) {
    return this.pair('equipment', safeName(name))
  }

  skin(sex: Sex) {
    return `${this.base}/skins/${sex}.jpg`
  }

  private pair(folder: string, name: string) {
    const path = `${this.base}/${folder}/${name}`
    let asset = this.shared.get(path)
    if (!asset) {
      if (folder === 'equipment') {
        const prefix = `${this.base}/equipment/`
        const cached = [...this.shared.keys()].filter((k) => k.startsWith(prefix))
        if (cached.length >= Library.MAX_EQUIPMENT) this.shared.delete(cached[0])
      }
      asset = Promise.all([
        get(`${path}.json`).then((r) => r.json() as Promise<Header>),
        get(`${path}.bin`).then((r) => r.arrayBuffer()),
      ]).then(([header, bytes]) => new Asset(header, bytes))
      // A failed download may be tried again.
      asset.catch(() => this.shared.delete(path))
      this.shared.set(path, asset)
    } else if (folder === 'equipment') {
      // Refresh LRU insertion order on hit.
      this.shared.delete(path)
      this.shared.set(path, asset)
    }
    return asset
  }
}
