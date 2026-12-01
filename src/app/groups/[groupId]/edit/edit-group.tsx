'use client'

import { GroupForm } from '@/components/group-form'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { RuntimeFeatureFlags } from '@/lib/featureFlags'
import { trpc } from '@/trpc/client'
import { useTranslations } from 'next-intl'
import { useCurrentGroup } from '../current-group-context'
import { GroupClosureButton } from './group-closure-button'

export const EditGroup = ({
  runtimeFeatureFlags,
}: {
  runtimeFeatureFlags: RuntimeFeatureFlags
}) => {
  const { groupId, group } = useCurrentGroup()
  const { data, isLoading } = trpc.groups.getDetails.useQuery({ groupId })
  const { mutateAsync } = trpc.groups.update.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('ClosedGroup')

  if (isLoading) return <></>

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('cardTitle')}</CardTitle>
          <CardDescription>
            {group?.closedAt
              ? t('cardDescriptionClosed')
              : t('cardDescriptionOpen')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GroupClosureButton />
        </CardContent>
      </Card>
      <GroupForm
        group={data?.group}
        onSubmit={async (groupFormValues, participantId) => {
          await mutateAsync({ groupId, participantId, groupFormValues })
          await utils.groups.invalidate()
        }}
        protectedParticipantIds={data?.participantsWithExpenses}
        enableGroupDeletion={runtimeFeatureFlags.enableGroupDeletion}
      />
    </>
  )
}
