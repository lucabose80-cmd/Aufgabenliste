import { useState, useEffect, useRef } from 'react';
import { useTaskContext } from '../context/TaskContext';
import {
  Box, Card, Typography, Button, Select, MenuItem, FormControl, InputLabel,
  Switch, Divider, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions,
  IconButton, TextField
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import GridViewIcon from '@mui/icons-material/GridView';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import HistoryIcon from '@mui/icons-material/History';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import SaveIcon from '@mui/icons-material/Save';
import CategoriesManager from './CategoriesManager';
import { isNativeAndroid, checkOtaUpdate, openExternalUrl } from '../utils/nativeBridge';
import { checkForApkUpdate, getInstalledApkInfo } from '../utils/apkUpdateCheck';
import { evaluateSyncStatusForDate } from '../utils/nihongoSync';
import { parseBackup } from '../utils/backup';
import AlarmSettingsCard from './AlarmSettingsCard';
import { APP_VERSION, CHANGELOG_ENTRIES } from '../data/changelog';

const COLORS = [
  { name: 'Terrakotta', hex: '#C4633B', darkHex: '#D9825B' },
  { name: 'Salbeigrün', hex: '#3E6E4F', darkHex: '#7FA98B' },
  { name: 'Bernstein', hex: '#B57B20', darkHex: '#E2B164' },
  { name: 'Schieferblau', hex: '#4A6FA5', darkHex: '#89ABD9' },
  { name: 'Bordeaux', hex: '#9B3D4E', darkHex: '#DE8595' },
  { name: 'Ozean', hex: '#0E7490', darkHex: '#62B8CE' },
  { name: 'Oliv', hex: '#6B7B3A', darkHex: '#A8B972' },
  { name: 'Graphit', hex: '#5C5855', darkHex: '#ADA49D' }
];

const Settings = () => {
  const {
    theme, accentColor, pinnedNavItems, saveSettings, resetHour, vacationMode, saveVacationMode,
    resetTaskStatistics, enableReadingFeature, taskColumns, saveTaskColumns,
    designStyle, saveDesignStyle,
    readingGoalBooksPerYear, readingGoalMinutesPerDay, saveReadingGoals,
    tasks, categories, books, readingSessions,
    nihongoSyncCode, saveNihongoSyncCode, nihongoDailyStatus, nihongoSyncState, refreshNihongoDailySync,
    getTodayDateString, calorieLogs, exportShoppingLists, importBackup
  } = useTaskContext();
  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === 'dark';
  const [otaChecking, setOtaChecking] = useState(false);
  const [otaStatusMsg, setOtaStatusMsg] = useState('');
  const [otaApplyFn, setOtaApplyFn] = useState(null);
  const [apkUpdateInfo, setApkUpdateInfo] = useState(null);
  const [installedApkInfo, setInstalledApkInfo] = useState(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [goalBooksInput, setGoalBooksInput] = useState(readingGoalBooksPerYear ? String(readingGoalBooksPerYear) : '');
  const [goalMinutesInput, setGoalMinutesInput] = useState(readingGoalMinutesPerDay ? String(readingGoalMinutesPerDay) : '');
  const [goalsSaved, setGoalsSaved] = useState(false);
  const [syncCodeInput, setSyncCodeInput] = useState(nihongoSyncCode || '');
  const [syncFeedback, setSyncFeedback] = useState('');
  useEffect(() => {
    setSyncCodeInput(nihongoSyncCode || '');
  }, [nihongoSyncCode]);

  useEffect(() => {
    let active = true;
    getInstalledApkInfo().then((info) => {
      if (active && info) {
        setInstalledApkInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleManualOtaCheck = async () => {
    setOtaChecking(true);
    setOtaStatusMsg('');
    const [otaRes, apkRes] = await Promise.all([
      checkOtaUpdate(),
      checkForApkUpdate({ force: true }),
    ]);
    setOtaChecking(false);
    setApkUpdateInfo(apkRes || null);
    if (otaRes?.status === 'ready' && otaRes.applyNow) {
      setOtaApplyFn(() => otaRes.applyNow);
    }
    if (apkRes && otaRes?.status === 'up-to-date') {
      setOtaStatusMsg(`Neues APK-Update (${apkRes.latestVersion || 'verfügbar'}) über App-Hub verfügbar.`);
    } else {
      setOtaStatusMsg(otaRes?.message || '');
    }
  };

  const handleThemeChange = (newTheme) => {
    saveSettings(newTheme, accentColor, undefined, pinnedNavItems);
  };

  const handleColorChange = (newColor) => {
    saveSettings(theme, newColor, undefined, pinnedNavItems);
  };

  const handleResetHourChange = (e) => {
    saveSettings(theme, accentColor, undefined, pinnedNavItems, undefined, undefined, e.target.value);
  };

  const handleSaveGoals = async () => {
    await saveReadingGoals(goalBooksInput, goalMinutesInput);
    setGoalsSaved(true);
    setTimeout(() => setGoalsSaved(false), 2200);
  };

  const backupFileInputRef = useRef(null);

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupNotice('');
    setBackupError('');
    try {
      const backup = parseBackup(await file.text());
      const summary = [
        [backup.tasks.length, 'Aufgaben'],
        [backup.books.length, 'Bücher'],
        [backup.readingSessions.length, 'Sessions'],
        [backup.shoppingLists.length, 'Einkaufslisten'],
      ].map(([count, label]) => `${count} ${label}`).join(', ');
      if (!window.confirm(`Backup mit ${summary} einspielen? Einträge, die es noch gibt, bekommen den Stand aus dem Backup. Alles andere bleibt unverändert.`)) return;
      await importBackup(backup);
      setBackupNotice(`Backup eingespielt (${summary}).`);
    } catch (err) {
      setBackupError(err.message || 'Das Backup konnte nicht eingespielt werden.');
    }
  };

  const handleExportBackup = async () => {
    setBackupNotice('');
    setBackupError('');
    let shoppingLists;
    try {
      shoppingLists = await exportShoppingLists();
    } catch {
      setBackupError('Die Einkaufslisten konnten nicht geladen werden. Bitte versuche es mit Internetverbindung erneut.');
      return;
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      appVersion: APP_VERSION,
      books,
      readingSessions,
      tasks,
      categories,
      calorieLogs,
      shoppingLists,
      settings: {
        theme,
        accentColor,
        resetHour,
        vacationMode,
        enableReadingFeature,
        taskColumns,
        designStyle,
        readingGoalBooksPerYear,
        readingGoalMinutesPerDay,
      },
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `aufgabenliste-backup-${dateStamp}.json`;

    try {
      const file = new File([jsonStr], filename, { type: 'application/json' });
      if (isNativeAndroid() && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Aufgabenliste Backup' });
        setBackupNotice(`Backup (${books.length} Bücher, ${readingSessions.length} Sessions, ${tasks.length} Aufgaben) geteilt.`);
        return;
      }
    } catch {
      // Fall back to standard download / clipboard below
    }

    try {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupNotice(`Backup gespeichert (${books.length} Bücher, ${readingSessions.length} Sessions, ${tasks.length} Aufgaben).`);
    } catch {
      try {
        await navigator.clipboard.writeText(jsonStr);
        setBackupNotice('Backup als JSON in die Zwischenablage kopiert.');
      } catch {
        setBackupNotice('Export konnte auf diesem Gerät nicht gestartet werden.');
      }
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pb: 10, maxWidth: 760, mx: 'auto' }}>
      {/* Erscheinungsbild & Akzentfarbe */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
        <Typography variant="h5" sx={{ mb: 2.5, fontWeight: 600 }}>
          Erscheinungsbild
        </Typography>

        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5, mb: 3.5 }}>
          <Box
            onClick={() => handleThemeChange('dark')}
            sx={{
              py: 2.5,
              px: 2,
              borderRadius: '14px',
              border: '1.5px solid',
              borderColor: theme === 'dark' ? 'primary.main' : 'divider',
              bgcolor: theme === 'dark' ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: 'primary.main' },
            }}
          >
            <DarkModeIcon sx={{ color: theme === 'dark' ? 'primary.main' : 'text.secondary', fontSize: 28 }} />
            <Typography variant="body2" fontWeight={600} color={theme === 'dark' ? 'primary.main' : 'text.primary'}>
              Dark Mode
            </Typography>
          </Box>
          <Box
            onClick={() => handleThemeChange('light')}
            sx={{
              py: 2.5,
              px: 2,
              borderRadius: '14px',
              border: '1.5px solid',
              borderColor: theme === 'light' ? 'primary.main' : 'divider',
              bgcolor: theme === 'light' ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: 'primary.main' },
            }}
          >
            <LightModeIcon sx={{ color: theme === 'light' ? 'primary.main' : 'text.secondary', fontSize: 28 }} />
            <Typography variant="body2" fontWeight={600} color={theme === 'light' ? 'primary.main' : 'text.primary'}>
              Light Mode
            </Typography>
          </Box>
        </Box>

        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5, fontWeight: 600 }}>
          Akzentfarbe
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 1.25 }}>
          {COLORS.map((c) => {
            const normalizedSelected = (accentColor || '').toLowerCase();
            const isSelected = normalizedSelected === c.hex.toLowerCase() || normalizedSelected === c.darkHex.toLowerCase();
            const swatchHex = isDark ? c.darkHex : c.hex;
            return (
              <Box
                key={c.hex}
                onClick={() => handleColorChange(c.hex)}
                sx={{
                  p: 1.5,
                  borderRadius: '14px',
                  border: '1.5px solid',
                  borderColor: isSelected ? swatchHex : 'divider',
                  bgcolor: isSelected ? alpha(swatchHex, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 0.75,
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    borderColor: swatchHex,
                    transform: 'translateY(-1px)',
                  },
                }}
              >
                <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: swatchHex }} />
                <Typography variant="caption" fontWeight={600} align="center" sx={{ fontSize: '0.72rem' }}>
                  {c.name}
                </Typography>
                {isSelected && (
                  <CheckCircleIcon
                    sx={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      color: swatchHex,
                      fontSize: 18,
                    }}
                  />
                )}
              </Box>
            );
          })}
        </Box>

        <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 3.5, mb: 1.5, fontWeight: 600 }}>
          Design-Stil
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 1.25 }}>
          {[
            {
              id: 'katalog',
              label: 'Katalog-Regal',
              desc: 'Kompakte 3er-Cover-Regale & dichte Aufgaben-Blöcke',
              tag: 'Standard',
            },
            {
              id: 'buchhandlung',
              label: 'Buchhandlung',
              desc: 'Holz-Auslagen je Status & Aufgaben-Karten',
              tag: null,
            },
            {
              id: 'classic',
              label: 'Klassisch (v2.8)',
              desc: 'Bisheriges Editorial-Paper-Design',
              tag: null,
            },
          ].map((preset) => {
            const active = (designStyle || 'katalog') === preset.id;
            return (
              <Box
                key={preset.id}
                onClick={() => saveDesignStyle(preset.id)}
                sx={{
                  position: 'relative',
                  p: 1.75,
                  borderRadius: '14px',
                  border: '1.5px solid',
                  borderColor: active ? 'primary.main' : 'divider',
                  bgcolor: active ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.45,
                  transition: 'all 0.2s ease',
                  '&:hover': { borderColor: 'primary.main' },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, pr: 3 }}>
                  <Typography variant="body2" fontWeight={700} color={active ? 'primary.main' : 'text.primary'}>
                    {preset.label}
                  </Typography>
                  {preset.tag && (
                    <Box
                      component="span"
                      sx={{
                        px: 0.7,
                        py: 0.1,
                        borderRadius: '6px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.24 : 0.14),
                        color: 'primary.main',
                      }}
                    >
                      {preset.tag}
                    </Box>
                  )}
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.35 }}>
                  {preset.desc}
                </Typography>
                {active && (
                  <CheckCircleIcon
                    sx={{
                      position: 'absolute',
                      top: 10,
                      right: 10,
                      color: 'primary.main',
                      fontSize: 18,
                    }}
                  />
                )}
              </Box>
            );
          })}
        </Box>

        <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 3.5, mb: 1.5, fontWeight: 600 }}>
          Aufgaben-Layout
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
          <Box
            onClick={() => saveTaskColumns(1)}
            sx={{
              py: 2,
              px: 2,
              borderRadius: '14px',
              border: '1.5px solid',
              borderColor: (taskColumns || 1) === 1 ? 'primary.main' : 'divider',
              bgcolor: (taskColumns || 1) === 1 ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.75,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: 'primary.main' },
            }}
          >
            <ViewAgendaIcon sx={{ color: (taskColumns || 1) === 1 ? 'primary.main' : 'text.secondary', fontSize: 26 }} />
            <Typography variant="body2" fontWeight={600} color={(taskColumns || 1) === 1 ? 'primary.main' : 'text.primary'}>
              1 Spalte
            </Typography>
          </Box>
          <Box
            onClick={() => saveTaskColumns(2)}
            sx={{
              py: 2,
              px: 2,
              borderRadius: '14px',
              border: '1.5px solid',
              borderColor: taskColumns === 2 ? 'primary.main' : 'divider',
              bgcolor: taskColumns === 2 ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08) : 'background.surfaceVariant',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.75,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: 'primary.main' },
            }}
          >
            <GridViewIcon sx={{ color: taskColumns === 2 ? 'primary.main' : 'text.secondary', fontSize: 26 }} />
            <Typography variant="body2" fontWeight={600} color={taskColumns === 2 ? 'primary.main' : 'text.primary'}>
              2 Spalten
            </Typography>
          </Box>
        </Box>
      </Card>

      <AlarmSettingsCard />

      {/* Kategorien verwalten */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
        <Typography variant="h5" sx={{ mb: 2, fontWeight: 600 }}>
          Kategorien verwalten
        </Typography>
        <CategoriesManager isEmbedded={true} />
      </Card>

      {/* Allgemeine Einstellungen */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        <Typography variant="h5" sx={{ fontWeight: 600 }}>
          Allgemein
        </Typography>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography variant="subtitle2" fontWeight={600}>Tageswechsel (Reset)</Typography>
            <Typography variant="body2" color="text.secondary">
              Um wie viel Uhr sollen deine täglichen Aufgaben zurückgesetzt werden?
            </Typography>
            {nihongoSyncCode && (
              <Typography variant="caption" color="primary.main" sx={{ display: 'block', mt: 0.5 }}>
                Synchronisiert sich automatisch mit Kanji-, Bunpou- &amp; Italiano-Trainer.
              </Typography>
            )}
          </Box>
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel id="reset-hour-label">Uhrzeit</InputLabel>
            <Select
              labelId="reset-hour-label"
              value={resetHour ?? 3}
              label="Uhrzeit"
              onChange={handleResetHourChange}
            >
              {[...Array(24)].map((_, i) => (
                <MenuItem key={i} value={i}>
                  {i.toString().padStart(2, '0')}:00 Uhr
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        <Divider />

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Box>
            <Typography variant="subtitle2" fontWeight={600}>Urlaubsmodus</Typography>
            <Typography variant="body2" color="text.secondary">
              Pausiert Aufgaben und schützt deine Streaks während du im Urlaub bist.
            </Typography>
          </Box>
          <Switch checked={vacationMode} onChange={(e) => saveVacationMode(e.target.checked)} color="primary" />
        </Box>

        <Divider />

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Box>
            <Typography variant="subtitle2" fontWeight={600}>Lesen-Tab anzeigen</Typography>
            <Typography variant="body2" color="text.secondary">
              Schalte den separaten &quot;Lesen&quot;-Tab für Lesestatistiken ein oder aus.
            </Typography>
          </Box>
          <Switch
            checked={enableReadingFeature}
            onChange={(e) => saveSettings(undefined, undefined, undefined, undefined, undefined, undefined, undefined, e.target.checked)}
            color="primary"
          />
        </Box>

        {enableReadingFeature !== false && (
          <>
            <Divider />
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={600}>Leseziele (optional)</Typography>
                <Typography variant="body2" color="text.secondary">
                  Leer lassen zum Ausblenden — sonst erscheint ein dezenter Fortschrittsbalken im Timer &amp; in der Statistik.
                </Typography>
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr auto' }, gap: 1.25, alignItems: 'center' }}>
                <TextField
                  label={`Jahresziel ${new Date().getFullYear()} (Bücher)`}
                  type="number"
                  size="small"
                  value={goalBooksInput}
                  onChange={(e) => setGoalBooksInput(e.target.value)}
                  placeholder="z. B. 24"
                  fullWidth
                />
                <TextField
                  label="Tagesziel (Minuten)"
                  type="number"
                  size="small"
                  value={goalMinutesInput}
                  onChange={(e) => setGoalMinutesInput(e.target.value)}
                  placeholder="z. B. 30"
                  fullWidth
                />
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<SaveIcon fontSize="small" />}
                  onClick={handleSaveGoals}
                  sx={{ borderRadius: '10px', px: 2, height: 40 }}
                >
                  {goalsSaved ? 'Gespeichert ✓' : 'Speichern'}
                </Button>
              </Box>
            </Box>
          </>
        )}
      </Card>

      {/* App-Verknüpfungen (Kanji, Bunpou & Italiano) */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
        <Typography variant="h5" fontWeight={600} sx={{ mb: 0.75 }}>
          App-Verknüpfungen (Kanji, Bunpou &amp; Italiano)
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Füge den Sync-Code aus den Einstellungen von Kanji-Trainer, Bunpou-Trainer oder Italiano-Trainer ein. Tägliche Aufgaben haken sich dann automatisch ab, sobald dein Tagesziel erreicht ist.
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.25, mb: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            label="Aufgabenliste-Sync-Code"
            placeholder="z. B. K9x2..."
            value={syncCodeInput}
            onChange={(e) => setSyncCodeInput(e.target.value)}
          />
          <Button
            variant="contained"
            onClick={async () => {
              const res = await saveNihongoSyncCode(syncCodeInput);
              if (!res.ok) {
                setSyncFeedback(res.error || 'Ungültiger Code.');
                return;
              }
              if (res.code) {
                const check = await refreshNihongoDailySync(res.code);
                setSyncFeedback(
                  check.ok
                    ? 'Verbunden! Heutiger Fortschritt geladen.'
                    : check.status === 'not_found'
                      ? 'Code gespeichert. Öffne Kanji-, Bunpou- oder Italiano-Trainer einmal mit Google-Login, damit erste Daten gesendet werden.'
                      : 'Code gespeichert.'
                );
              } else {
                setSyncFeedback('Verknüpfung getrennt.');
              }
            }}
            sx={{ borderRadius: '10px', px: 2.5, whiteSpace: 'nowrap' }}
          >
            Verbinden
          </Button>
        </Box>
        {nihongoSyncCode && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 1 }}>
            <Button
              size="small"
              variant="outlined"
              onClick={async () => {
                const check = await refreshNihongoDailySync();
                setSyncFeedback(check.ok ? 'Aktualisiert.' : 'Noch keine Daten gefunden.');
              }}
              sx={{ borderRadius: '8px' }}
            >
              Aktualisieren
            </Button>
            <Button
              size="small"
              color="error"
              variant="text"
              onClick={async () => {
                await saveNihongoSyncCode('');
                setSyncCodeInput('');
                setSyncFeedback('Verknüpfung getrennt.');
              }}
            >
              Trennen
            </Button>
            <Typography variant="caption" color="text.secondary">
              Status:{' '}
              {nihongoSyncState === 'connected'
                ? 'Verbunden'
                : nihongoSyncState === 'connecting'
                  ? 'Verbindet…'
                  : nihongoSyncState === 'not_found'
                    ? 'Warte auf erste Daten'
                    : nihongoSyncState === 'error'
                      ? 'Fehler beim Laden'
                      : 'Nicht verbunden'}
            </Typography>
          </Box>
        )}
        {nihongoDailyStatus && (() => {
          const todayStr = getTodayDateString ? getTodayDateString() : new Date().toISOString().slice(0, 10);
          const k = evaluateSyncStatusForDate(nihongoDailyStatus, 'kanji', todayStr);
          const b = evaluateSyncStatusForDate(nihongoDailyStatus, 'bunpou', todayStr);
          const it = evaluateSyncStatusForDate(nihongoDailyStatus, 'italiano', todayStr);
          return (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              Heute: {k.shortLabel} · {b.shortLabel} · {it.shortLabel}
            </Typography>
          );
        })()}
        {syncFeedback && (
          <Typography variant="caption" color={nihongoSyncState === 'error' ? 'error.main' : 'success.main'} fontWeight={600} sx={{ display: 'block', mt: 0.75 }}>
            {syncFeedback}
          </Typography>
        )}
      </Card>

      {/* Daten-Backup (JSON) */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
        <Typography variant="h5" fontWeight={600} sx={{ mb: 0.75 }}>
          Daten-Backup
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Sichere Aufgaben, Bücher, Bewertungen, Lese-Sessions und Einkaufslisten als Datei auf deinem Gerät und spiele sie bei Bedarf wieder ein. Einstellungen werden beim Einspielen nicht verändert.
        </Typography>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon fontSize="small" />}
          onClick={handleExportBackup}
          sx={{ borderRadius: '10px' }}
        >
          Backup als JSON sichern
        </Button>
        <Button
          variant="outlined"
          startIcon={<UploadFileIcon fontSize="small" />}
          onClick={() => backupFileInputRef.current?.click()}
          sx={{ borderRadius: '10px', ml: { xs: 0, sm: 1.25 }, mt: { xs: 1, sm: 0 } }}
        >
          Backup einspielen
        </Button>
        <input ref={backupFileInputRef} type="file" accept="application/json,.json" hidden onChange={handleImportBackup} />
        {backupError && (
          <Typography variant="caption" color="error" role="alert" fontWeight={600} sx={{ display: 'block', mt: 1.25 }}>
            {backupError}
          </Typography>
        )}
        {backupNotice && (
          <Typography variant="caption" color="success.main" fontWeight={600} sx={{ display: 'block', mt: 1.25 }}>
            ✓ {backupNotice}
          </Typography>
        )}
      </Card>

      {/* App-Updates & Verlauf */}
      <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.75 }}>
          <Typography variant="h5" fontWeight={600}>
            App-Updates &amp; Verlauf
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            {installedApkInfo?.version && (
              <Box
                sx={{
                  px: 1.05,
                  py: 0.25,
                  borderRadius: '8px',
                  bgcolor: 'background.surfaceVariant',
                  color: 'text.secondary',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                APK v{installedApkInfo.version}
              </Box>
            )}
            <Box
              sx={{
                px: 1.15,
                py: 0.25,
                borderRadius: '8px',
                bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.18 : 0.12),
                color: 'primary.main',
                fontSize: '0.74rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              v{APP_VERSION}
            </Box>
          </Box>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {isNativeAndroid()
            ? 'Prüft auf Web-Updates (OTA) sowie neue Android-APK-Versionen über App-Hub.'
            : 'Übersicht über die aktuellen Neuerungen und Versionen der App.'}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', alignItems: 'center' }}>
          {isNativeAndroid() && (
            <Button
              variant="outlined"
              startIcon={otaChecking ? <CircularProgress size={16} color="inherit" /> : <SystemUpdateAltIcon fontSize="small" />}
              disabled={otaChecking}
              onClick={handleManualOtaCheck}
              sx={{ borderRadius: '10px' }}
            >
              {otaChecking ? 'Prüfe...' : 'Nach Updates suchen'}
            </Button>
          )}
          <Button
            variant="outlined"
            startIcon={<HistoryIcon fontSize="small" />}
            onClick={() => setChangelogOpen(true)}
            sx={{ borderRadius: '10px', borderColor: 'divider', color: 'text.primary' }}
          >
            Update-Verlauf
          </Button>
          {otaApplyFn && (
            <Button
              variant="contained"
              onClick={() => otaApplyFn()}
              sx={{ borderRadius: '10px' }}
            >
              Update jetzt laden
            </Button>
          )}
        </Box>
        {otaStatusMsg && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            {otaStatusMsg}
          </Typography>
        )}
        {apkUpdateInfo && (
          <Box
            sx={{
              mt: 1.75,
              p: 1.5,
              borderRadius: '14px',
              bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.14 : 0.08),
              border: '1px solid',
              borderColor: alpha(muiTheme.palette.primary.main, 0.28),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.25,
              flexWrap: 'wrap',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" fontWeight={700}>
                Neue Android-APK: {apkUpdateInfo.latestVersion || 'Update verfügbar'}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                Installiert: v{apkUpdateInfo.currentVersion}
                {apkUpdateInfo.sizeLabel ? ` · ${apkUpdateInfo.sizeLabel}` : ''}
              </Typography>
            </Box>
            <Button
              variant="contained"
              size="small"
              startIcon={<DownloadIcon fontSize="small" />}
              onClick={() => openExternalUrl(apkUpdateInfo.updateUrl)}
              sx={{ borderRadius: '10px' }}
            >
              APK im Browser laden{apkUpdateInfo.sizeLabel ? ` (${apkUpdateInfo.sizeLabel})` : ''}
            </Button>
          </Box>
        )}
      </Card>

      {/* Gefahrenzone */}
      <Card
        sx={{
          p: { xs: 2.5, sm: 3.5 },
          borderRadius: '18px',
          bgcolor: alpha(muiTheme.palette.error.main, isDark ? 0.1 : 0.06),
          borderColor: alpha(muiTheme.palette.error.main, 0.28),
        }}
      >
        <Typography variant="h5" gutterBottom color="error.main" fontWeight={600}>
          Gefahrenzone
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          Hier kannst du alle Statistiken und Erledigungen deiner Aufgaben unwiderruflich zurücksetzen. Deine Lese-Statistiken bleiben erhalten.
        </Typography>
        <Button 
          variant="contained" 
          color="error" 
          onClick={() => setResetConfirmOpen(true)}
          sx={{ borderRadius: '10px' }}
        >
          Statistiken zurücksetzen
        </Button>
      </Card>

      {/* Bestätigungs-Dialog für Statistik-Reset */}
      <Dialog open={resetConfirmOpen} onClose={() => setResetConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Statistiken zurücksetzen?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Alle abgeschlossenen Aufgaben und Streaks werden unwiderruflich gelöscht. Deine Bücher und Lese-Statistiken bleiben vollständig erhalten.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setResetConfirmOpen(false)} sx={{ borderRadius: '10px' }}>
            Abbrechen
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              setResetConfirmOpen(false);
              resetTaskStatistics();
            }}
            sx={{ borderRadius: '10px', px: 2.5 }}
          >
            Unwiderruflich löschen
          </Button>
        </DialogActions>
      </Dialog>

      {/* Update-Verlauf Dialog */}
      <Dialog open={changelogOpen} onClose={() => setChangelogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <span>Update-Verlauf</span>
          <IconButton size="small" onClick={() => setChangelogOpen(false)} sx={{ color: 'text.secondary' }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important', pb: 3 }}>
          {CHANGELOG_ENTRIES.map((entry, idx) => (
            <Box
              key={entry.version}
              sx={{
                p: 2,
                borderRadius: '14px',
                bgcolor: 'background.surfaceVariant',
                border: '1px solid',
                borderColor: idx === 0 ? alpha(muiTheme.palette.primary.main, 0.4) : 'divider',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 0.75 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box
                    sx={{
                      px: 1,
                      py: 0.2,
                      borderRadius: '8px',
                      bgcolor: idx === 0
                        ? alpha(muiTheme.palette.primary.main, isDark ? 0.22 : 0.14)
                        : 'background.paper',
                      color: idx === 0 ? 'primary.main' : 'text.secondary',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    v{entry.version}
                  </Box>
                  {idx === 0 && (
                    <Typography variant="caption" color="primary.main" fontWeight={700}>
                      Aktuell
                    </Typography>
                  )}
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {entry.date}
                </Typography>
              </Box>
              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.75 }}>
                {entry.title}
              </Typography>
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  color: 'text.secondary',
                  '& li': { mb: 0.45, fontSize: '0.84rem', lineHeight: 1.5 },
                  '& li:last-child': { mb: 0 },
                }}
              >
                {entry.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </Box>
            </Box>
          ))}
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default Settings;
