import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { windowClient } from '@/commands';
import { Button } from '@/components/ui/button';
import { Splash } from '@/components/splash';
import { formatRimrError } from '@/commands/errors';
import { useBootstrapStatus } from '@/queries/app';
import { queryKeys } from '@/queries/keys';

export function AppBootstrap({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [prepared, setPrepared] = useState(false);
  const bootstrap = useBootstrapStatus();
  useEffect(() => {
    if (bootstrap.data?.status !== 'ready') return;
    client.setQueryData(queryKeys.appConfig, bootstrap.data.config);
    setPrepared(true);
  }, [bootstrap.data, client]);

  if (bootstrap.isError) {
    return (
      <StartupFailure
        message={formatRimrError(bootstrap.error).title}
        onRetry={() => void bootstrap.refetch()}
      />
    );
  }
  if (bootstrap.data?.status === 'recoveryRequired') {
    const error = bootstrap.data.error;
    return <StartupFailure message={error.message} path={error.path ?? undefined} />;
  }
  if (!prepared) return <Splash message={t('common.loadingRimr')} className="h-screen" />;
  return children;
}

function StartupFailure({
  message,
  path,
  onRetry,
}: {
  message: string;
  path?: string;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <main className="flex h-screen items-center justify-center p-6">
      <section className="max-w-xl space-y-3 text-sm" role="alert">
        <h1 className="font-semibold">{t('bootstrap.failed')}</h1>
        <p>{message}</p>
        {path ? <p className="break-all text-muted-foreground">{path}</p> : null}
        <p className="text-muted-foreground">{t('bootstrap.recovery')}</p>
        <div className="flex gap-2">
          {onRetry ? <Button onClick={onRetry}>{t('common.retry')}</Button> : null}
          <Button variant="outline" onClick={() => void windowClient.close()}>
            {t('window.close')}
          </Button>
        </div>
      </section>
    </main>
  );
}
