// Turns CLI input files into recording segments: raw captures (.pcap/.pcapng) are decoded here,
// segment files (.ndjson / .ndjson.gz, what the app uploads) are parsed and re-validated.

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { type PcapRecording, parseSegment, type RecordingSegment, recordPcap } from '@ang/albion'
import type { GameData } from '@ang/game-data'

export const APP_VERSION = 'cli-0.3.0'

export interface InputSource {
  file: string
  kind: 'pcap' | 'segment'
  segments: RecordingSegment[]
  recording?: PcapRecording
  rejected: number
}

export function isSegmentFile(file: string): boolean {
  return /\.ndjson(\.gz)?$/i.test(file)
}

export function loadInput(file: string, gd: GameData): InputSource {
  const bytes = readFileSync(file)
  if (isSegmentFile(file)) {
    const text = file.toLowerCase().endsWith('.gz') ? gunzipSync(bytes).toString('utf8') : bytes.toString('utf8')
    const { segment, rejected } = parseSegment(text, gd)
    return { file: basename(file), kind: 'segment', segments: [segment], rejected }
  }
  const recording = recordPcap(bytes, gd, { appVersion: APP_VERSION })
  return { file: basename(file), kind: 'pcap', segments: recording.segments, recording, rejected: 0 }
}
