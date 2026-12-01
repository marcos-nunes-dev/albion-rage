// The battle's single report: every open session that recorded the fight, analyzed together.

import type { BattleReport } from '@ang/analysis'
import { reportResponse, textResponse } from '../../../../lib/report-response'
import { publicClient } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data } = await publicClient().from('battles').select('report, listed, verified_at').eq('id', id).maybeSingle()
  if (!data?.report) return textResponse('O relatório desta batalha ainda está sendo preparado.', 404)
  // shown as the battle page itself: a way back to the list
  const seal = data.verified_at
    ? { ok: true, text: 'Confirmada no killboard', title: 'As mortes gravadas batem com o killboard oficial do Albion.' }
    : {
        ok: false,
        text: 'Não confirmada no killboard',
        title: 'Fora da lista de batalhas até o killboard oficial do Albion confirmar as mortes gravadas.',
      }
  return reportResponse(data.report as BattleReport, [{ href: '/batalhas', label: 'Batalhas' }], seal)
}
