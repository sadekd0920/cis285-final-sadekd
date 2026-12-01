'use client'

import { useToast } from '@/components/ui/use-toast'
import { TRPCClientError } from '@trpc/client'
import { useTranslations } from 'next-intl'

/**
 * Shows why the server rejected an expense mutation, e.g. because the group is
 * closed (FORBIDDEN, see src/lib/group-closure.ts).
 */
export function useExpenseErrorToast() {
  const t = useTranslations('ClosedGroup.RejectedToast')
  const { toast } = useToast()

  return (error: unknown) => {
    const isClosed =
      error instanceof TRPCClientError && error.data?.code === 'FORBIDDEN'
    toast({
      title: isClosed ? t('title') : t('generic'),
      description: error instanceof Error ? error.message : undefined,
      variant: 'destructive',
    })
  }
}
