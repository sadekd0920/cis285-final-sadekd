'use client'

import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { useActiveUser } from '@/lib/hooks'
import { trpc } from '@/trpc/client'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { useCurrentGroup } from '../current-group-context'

/** "Close group" or "Reopen group", depending on the group's current state. */
export function GroupClosureButton() {
  const { group, groupId } = useCurrentGroup()
  const t = useTranslations('ClosedGroup')
  const { toast } = useToast()
  const activeUserId = useActiveUser(groupId)
  const close = trpc.groups.close.useMutation()
  const reopen = trpc.groups.reopen.useMutation()
  const utils = trpc.useUtils()
  const [isPending, setIsPending] = useState(false)

  if (!group) return null
  const isClosed = group.closedAt != null

  const toggle = async () => {
    setIsPending(true)
    try {
      const input = { groupId, participantId: activeUserId ?? undefined }
      await (isClosed ? reopen : close).mutateAsync(input)
      await utils.groups.invalidate()
    } catch {
      toast({
        title: t('ErrorToast.title'),
        description: t('ErrorToast.description'),
        variant: 'destructive',
      })
    } finally {
      setIsPending(false)
    }
  }

  const Icon = isPending ? Loader2 : isClosed ? LockOpen : Lock
  return (
    <Button
      type="button"
      variant={isClosed ? 'default' : 'destructive'}
      onClick={toggle}
      disabled={isPending}
    >
      <Icon className={`w-4 h-4 mr-2 ${isPending ? 'animate-spin' : ''}`} />
      {isClosed ? t('reopen') : t('close')}
    </Button>
  )
}
