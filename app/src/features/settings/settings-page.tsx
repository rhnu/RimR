import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Splash } from '@/components/splash';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Col, Row } from '@/components/ui/layout';
import type { ReminderPreference } from '@/features/mod-changes/model';
import { useModChangesStore } from '@/stores/mod-changes-store';
import { PathSettingsForm } from './path-settings-form';
import { usePathSettings } from './path-settings-provider';

export function SettingsPage() {
  const { t } = useTranslation();
  const settings = usePathSettings();

  if (settings.config.isLoading) {
    return <Splash message={t('settings.loadingConfig')} />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">{t('settings.configTitle')}</CardTitle>
        </CardHeader>
        <PathSettingsForm
          allowClear
          saveLabel={t('common.save')}
          onSaved={() => toast.success(t('toast.settingsSaved'))}
        />
      </Card>

      <ModChangesSettings />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">{t('settings.sessionTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => settings.clearCache(() => toast.success(t('toast.cacheCleared')))}
            disabled={settings.pending != null}
          >
            {settings.pending === 'clearCache' ? <Loader2 className="size-4 animate-spin" /> : null}
            {t('settings.clearCache')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ModChangesSettings() {
  const { t } = useTranslation();
  const reminder = useModChangesStore((state) => state.reminder);
  const setReminder = useModChangesStore((state) => state.setReminder);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">{t('modChanges.reminder')}</CardTitle>
      </CardHeader>
      <Col asChild>
        <CardContent>
          <Row asChild wrap className="text-xs">
            <label>
              {t('modChanges.remindSince')}
              <select
                className="h-8 max-w-full border border-input-border bg-background px-2 focus-visible:ring-1 focus-visible:ring-ring"
                value={reminder}
                onChange={(event) => setReminder(event.target.value as ReminderPreference)}
              >
                {(['game', 'rimr', 'off'] as const).map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`modChanges.${mode}`)}
                  </option>
                ))}
              </select>
            </label>
          </Row>
          <p className="text-xs text-muted-foreground">{t('modChanges.reminderHint')}</p>
        </CardContent>
      </Col>
    </Card>
  );
}
