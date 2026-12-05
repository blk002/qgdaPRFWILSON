import React from 'react';
import { toast } from 'sonner';
import {
  Palette,
  Sun,
  Moon,
  Check,
  User,
  Volume2,
  VolumeX,
  Shield,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { assetUrl } from '../../lib/assets';
import { THEME_LIST } from '../../lib/themes';

const notificationsSupported = typeof Notification !== 'undefined';

export default function ConfigProfileTab({
  isDarkMode,
  setIsDarkMode,
  activeTheme,
  selectTheme,
  userStats,
  setGlobalModal,
  enableSounds,
  setEnableSounds,
  pushSettings,
  setPushSettings,
  pushTime,
  setPushTime,
}) {
  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-sky-500" />
              <span>Aparência e temas completos</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Personalize fundo, cartões, bordas e cores de destaque. Todos os temas estão liberados gratuitamente.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setIsDarkMode(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                !isDarkMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span>Claro</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDarkMode(true)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isDarkMode
                  ? 'bg-slate-900 text-white border border-slate-700'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-sky-400" />
              <span>Escuro</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {THEME_LIST.map((theme) => {
            const isSelected = (activeTheme || 'blue') === theme.id;
            const pBg = isDarkMode ? theme.slate[950] : theme.slate[50];
            const pCard = isDarkMode ? theme.slate[900] : '#ffffff';
            const pBorder = isDarkMode ? theme.slate[800] : theme.slate[200];
            const pMuted = isDarkMode ? theme.slate[700] : theme.slate[300];
            const pText = isDarkMode ? theme.slate[100] : theme.slate[900];
            const pAccent = isDarkMode ? theme.sky[500] : theme.sky[600];
            const pAccentSoft = isDarkMode ? theme.sky[400] : theme.sky[600];

            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => selectTheme(theme.id)}
                className={`group rounded-xl border p-3 text-left transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-sky-500 bg-sky-500/[0.06] ring-1 ring-sky-500/30'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-slate-850/40'
                }`}
              >
                <div
                  className="w-full h-20 rounded-lg p-2.5 border flex flex-col justify-between transition-transform group-hover:scale-[1.01]"
                  style={{ backgroundColor: pBg, borderColor: pBorder }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: pAccentSoft }} />
                      <span className="w-10 h-1.5 rounded-full" style={{ backgroundColor: pText, opacity: 0.75 }} />
                    </div>
                    <span className="w-6 h-1.5 rounded-full" style={{ backgroundColor: pMuted }} />
                  </div>

                  <div
                    className="rounded-md p-2 border flex items-center justify-between gap-2"
                    style={{ backgroundColor: pCard, borderColor: pBorder }}
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="w-3/4 h-1.5 rounded-full" style={{ backgroundColor: pText, opacity: 0.85 }} />
                      <div className="w-1/2 h-1 rounded-full" style={{ backgroundColor: pMuted }} />
                    </div>
                    <span
                      className="w-6 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: pAccent }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {theme.name}
                    </span>
                    {isSelected ? (
                      <span className="w-4 h-4 rounded-full bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <span className="w-2 h-2 rounded-full border border-slate-400/40" style={{ backgroundColor: theme.slate[950] }} />
                        <span className="w-2 h-2 rounded-full border border-slate-400/40" style={{ backgroundColor: theme.slate[800] }} />
                        <span className="w-2 h-2 rounded-full border border-slate-400/40" style={{ backgroundColor: theme.sky[400] }} />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                    {theme.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-5">
          <User className="w-4 h-4 text-sky-500" />
          <span>Identidade e preferências</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-3">
              Foto de perfil
            </span>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0">
                {userStats.avatar ? (
                  <img src={assetUrl(userStats.avatar)} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <User className="w-6 h-6 text-slate-400" />
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="h-9 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition-colors">
                  Enviar foto
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 500 * 1024) {
                        setGlobalModal({ title: 'Arquivo muito grande', message: 'A imagem deve ter no máximo 500KB.', isAlert: true });
                        return;
                      }
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        useStore.setState(s => ({ userStats: { ...s.userStats, avatar: reader.result } }));
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {userStats.avatar && (
                  <button
                    type="button"
                    onClick={() => useStore.setState(s => ({ userStats: { ...s.userStats, avatar: '' } }))}
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline text-left cursor-pointer"
                  >
                    Remover foto
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
              JPG ou PNG até 500KB.
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-3">
              Feedback sonoro
            </span>
            <button
              type="button"
              onClick={() => setEnableSounds(!enableSounds)}
              className={`flex items-center gap-3.5 p-3.5 rounded-xl border transition-colors w-full max-w-xs cursor-pointer ${
                enableSounds
                  ? 'bg-sky-50/70 border-sky-200 text-sky-800 dark:bg-sky-950/30 dark:border-sky-900/60 dark:text-sky-300'
                  : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-850 dark:border-slate-800 dark:text-slate-400'
              }`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${enableSounds ? 'bg-sky-600 text-white' : 'bg-slate-300 dark:bg-slate-700 text-white'}`}>
                {enableSounds ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </div>
              <div className="text-left">
                <p className="text-xs font-semibold">{enableSounds ? 'Sons ativados' : 'Sons desativados'}</p>
                <p className="text-[11px] opacity-80">Efeitos sutis ao ganhar XP e concluir revisões.</p>
              </div>
            </button>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-5">
          <Shield className="w-4 h-4 text-sky-500" />
          <span>Notificações e lembretes</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
              Ative notificações no navegador para receber lembretes de revisões FSRS acumuladas e alertas para manter sua ofensiva diária.
            </p>
            {notificationsSupported && Notification.permission === 'default' && (
              <button
                type="button"
                onClick={() => {
                  Notification.requestPermission().then(perm => {
                    if (perm === 'granted') {
                      setPushSettings({ ...pushSettings, enabled: true });
                      toast.success('Notificações autorizadas.');
                    } else {
                      toast.error('Permissão de notificações recusada.');
                    }
                  });
                }}
                className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
              >
                Ativar notificações no navegador
              </button>
            )}
            {notificationsSupported && Notification.permission === 'granted' && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="w-4 h-4" />
                Permissão concedida pelo navegador
              </p>
            )}
            {notificationsSupported && Notification.permission === 'denied' && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4" />
                Notificações bloqueadas nas configurações do navegador
              </p>
            )}
            {!notificationsSupported && (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <AlertTriangle className="w-4 h-4" />
                Este navegador não suporta notificações nativas
              </p>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl">
            <label className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Alertas ativos</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Liga ou desliga todos os lembretes.</p>
              </div>
              <input
                type="checkbox"
                checked={pushSettings.enabled}
                disabled={!notificationsSupported || Notification.permission !== 'granted'}
                onChange={(e) => setPushSettings({ ...pushSettings, enabled: e.target.checked })}
                className="w-4 h-4 rounded accent-sky-600 cursor-pointer disabled:cursor-not-allowed"
              />
            </label>

            {pushSettings.enabled && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Horário do lembrete</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Horário diário para iniciar os estudos.</p>
                </div>
                <input
                  type="time"
                  value={pushTime || '08:00'}
                  onChange={(e) => setPushTime(e.target.value)}
                  className="h-8 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                />
              </div>
            )}

            <label className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Ofensiva em risco</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Aviso no fim do dia caso ainda não tenha estudado.</p>
              </div>
              <input
                type="checkbox"
                checked={pushSettings.streakWarning}
                disabled={!pushSettings.enabled}
                onChange={(e) => setPushSettings({ ...pushSettings, streakWarning: e.target.checked })}
                className="w-4 h-4 rounded accent-sky-600 cursor-pointer disabled:cursor-not-allowed"
              />
            </label>

            <label className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Revisões acumuladas</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Alerta quando houver mais de 5 revisões pendentes.</p>
              </div>
              <input
                type="checkbox"
                checked={pushSettings.reviewsPending}
                disabled={!pushSettings.enabled}
                onChange={(e) => setPushSettings({ ...pushSettings, reviewsPending: e.target.checked })}
                className="w-4 h-4 rounded accent-sky-600 cursor-pointer disabled:cursor-not-allowed"
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
}
