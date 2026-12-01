'use client'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { formatDate } from '@/lib/utils'
import { Lock } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCurrentGroup } from './current-group-context'
import { GroupClosureButton } from './edit/group-closure-button'

/** Banner shown on every group page while the group is closed. */
export const ClosedGroupNotice = () => {
  const { group } = useCurrentGroup()
  const t = useTranslations('ClosedGroup')
  const locale = useLocale()

  if (!group?.closedAt) return null

  return (
    <Card className="border-red-700" data-testid="closed-group-notice">
      <CardHeader>
        <CardTitle className="text-red-700 flex items-center gap-2">
          <Lock className="w-5 h-5" />
          {t('bannerTitle')}
        </CardTitle>
        <CardDescription>
          {t('bannerDescription', {
            date: formatDate(group.closedAt, locale, { dateStyle: 'long' }),
          })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <GroupClosureButton />
      </CardContent>
    </Card>
  )
}
