// The battle's single report: every open session that recorded the fight, analyzed together.

import type { BattleReport } from '@ang/analysis'
import { reportResponse, textResponse } from '../../../../lib/report-response'
import { publicClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data } = await publicClient().from('battles').select('report, verified_at, verify_at').eq('id', id).maybeSingle()
  if (!data?.report) return textResponse('O relatório desta batalha ainda está sendo preparado.', 404)
  // shown as the battle page itself: a way back to the list
  const seal = data.verified_at
    ? {
        ok: true,
        text: 'Confirmada no killboard',
        title: 'A luta aparece no killboard oficial do Albion com os mesmos jogadores, na mesma hora.',
      }
    : data.verify_at
      ? {
          ok: false,
          text: 'Ainda não confirmada',
          title: 'O killboard oficial do Albion costuma levar horas para mostrar uma luta. Conferimos até ele confirmar.',
        }
      : { ok: false, text: 'Não confirmada no killboard', title: 'A luta não apareceu no killboard oficial do Albion.' }
  return reportResponse(data.report as BattleReport, [{ href: '/batalhas', label: 'Batalhas' }], seal)
}
