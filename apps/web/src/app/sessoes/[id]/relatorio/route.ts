// A session's own report (the private view of a protected session, behind its password).

import type { BattleReport } from '@ang/analysis'
import { reportResponse, textResponse } from '../../../../lib/report-response'
import { sessionReport } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const state = await sessionReport(id)
  if (!state?.report)
    return state?.locked ? textResponse('Relatório protegido por senha.', 403) : textResponse('Relatório não encontrado.', 404)
  return reportResponse(state.report as BattleReport)
}
