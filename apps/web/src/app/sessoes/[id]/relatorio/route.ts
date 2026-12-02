// A session's own report (the private view of a protected session, behind its password).

import type { BattleReport } from '@ang/analysis'
import { translator } from '@ang/i18n'
import { reportLang } from '../../../../lib/i18n'
import { reportResponse, textResponse } from '../../../../lib/report-response'
import { sessionReport } from '../../../../lib/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const lang = await reportLang(request)
  const t = translator(lang)
  const state = await sessionReport(id)
  if (!state?.report)
    return state?.locked ? textResponse(t('Relatório protegido por senha.'), 403) : textResponse(t('Relatório não encontrado.'), 404)
  return reportResponse(state.report as BattleReport, [], undefined, undefined, lang)
}
