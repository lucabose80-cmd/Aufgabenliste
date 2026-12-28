import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { ThemeProvider, CssBaseline, Box, AppBar, Toolbar, Typography, IconButton, Button, BottomNavigation, BottomNavigationAction, Paper, Snackbar, Badge, Dialog, DialogContent, CircularProgress } from '@mui/material';
import { alpha } from '@mui/material/styles';
import NotificationsIcon from '@mui/icons-material/Notifications';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import AssignmentIcon from '@mui/icons-material/Assignment';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import SettingsIcon from '@mui/icons-material/Settings';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import { createAppTheme } from './Theme';
import { TaskProvider, useTaskContext } from './context/TaskContext';
import Sidebar from './components/Sidebar';
import TaskGrid from './components/TaskGrid';
import TaskCreator from './components/TaskCreator';
import AuthModal from './components/AuthModal';
import NotificationManager from './components/NotificationManager';
import Invitations from './components/Invitations';
import ProfileModal from './components/ProfileModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { db } from './firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { initOfflineFirstOtaUpdater, notifyNativeAppResumed, openExternalUrl, checkOtaUpdate } from './utils/nativeBridge';
import { checkForApkUpdate } from './utils/apkUpdateCheck';
import { APP_VERSION } from './data/changelog';
import { resetSafeConfetti } from './utils/safeConfetti';
import BookCompletionModal from './components/BookCompletionModal';

// Code-split secondary views so initial app startup stays lean and fast
const CategoriesManager = lazy(() => import('./components/CategoriesManager'));
const PastReview = lazy(() => import('./components/PastReview'));
const ReadingSpeed = lazy(() => import('./components/ReadingSpeed'));
const Settings = lazy(() => import('./components/Settings'));
const ShoppingList = lazy(() => import('./components/ShoppingList'));
const SharedShelfView = lazy(() => import('./components/SharedShelfView'));

const CURRENT_APP_VERSION = APP_VERSION;

function MainApp() {
  const [currentView, setCurrentView] = useState('home');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isInvitationsModalOpen, setIsInvitationsModalOpen] = useState(false);
  const [userDisplayName, setUserDisplayName] = useState('');
  
  const [hasUpdate, setHasUpdate] = useState(() => {
    return localStorage.getItem('app_version') !== CURRENT_APP_VERSION;
  });
  
  const { user } = useAuth();
  const {
    snackbarInfo, closeSnackbar, pendingTasks, pendingLists,
    enableReadingFeature, pendingWidgetFinish, pendingOpenTab, clearPendingOpenTab, isLoading,
  } = useTaskContext();
  const [otaUpdateInfo, setOtaUpdateInfo] = useState(null);
  const [otaApplying, setOtaApplying] = useState(false);
  const [apkUpdateInfo, setApkUpdateInfo] = useState(null);
  const dismissedApkSessionRef = useRef(null);
  
  const pendingCount = (pendingTasks?.length || 0) + (pendingLists?.length || 0) + (hasUpdate ? 1 : 0);

  useEffect(() => {
    if (pendingWidgetFinish) {
      setCurrentView('reading-speed');
    }
  }, [pendingWidgetFinish]);

  useEffect(() => {
    if (!pendingOpenTab || isLoading) return;
    const allowed = ['home', 'shopping', 'settings', 'past-review', ...(enableReadingFeature !== false ? ['reading-speed'] : [])];
    if (allowed.includes(pendingOpenTab)) {
      setCurrentView(pendingOpenTab);
    }
    clearPendingOpenTab();
  }, [pendingOpenTab, isLoading, enableReadingFeature]);

  useEffect(() => {
    let active = true;
    initOfflineFirstOtaUpdater((applyNow, info) => {
      if (active && applyNow) {
        setOtaUpdateInfo({
          applyNow,
          appVersion: info?.appVersion || null,
          size: info?.size || null,
          version: info?.version || null,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    checkForApkUpdate().then((info) => {
      if (active && info && info.versionKey !== dismissedApkSessionRef.current) {
        setApkUpdateInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Android WebView / PWA resume self-heal:
  // Releases interrupted touch/drag gestures on background and clears any stuck invisible
  // MUI modal overlays, aria-hidden/inert locks, or body pointer-events on resume.
  useEffect(() => {
    let active = true;
    let wasBackgrounded = false;
    let lastUpdateCheckTs = Date.now();
    let healTimer = null;
    let lastResumeTs = 0;

    const releaseStuckPointers = () => {
      try {
        window.dispatchEvent(new Event('pointercancel'));
        window.dispatchEvent(new Event('touchcancel'));
        window.dispatchEvent(new Event('mouseup'));
      } catch {
        // ignore
      }
    };

    const healStuckOverlaysAndLocks = () => {
      resetSafeConfetti();
      try {
        const modals = Array.from(document.querySelectorAll('.MuiModal-root'));
        let hasVisibleModal = false;

        modals.forEach((modal) => {
          const style = window.getComputedStyle(modal);
          const isHiddenClass = modal.classList.contains('MuiModal-hidden');
          const isHiddenStyle = style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0';
          const contentEl = modal.querySelector('.MuiDialog-paper, .MuiPaper-root, .MuiDrawer-paper, .MuiPopover-paper');
          const contentHidden = contentEl ? window.getComputedStyle(contentEl).opacity === '0' : false;

          if (isHiddenClass || isHiddenStyle || contentHidden) {
            modal.style.pointerEvents = 'none';
          } else {
            if (modal.style.pointerEvents === 'none') {
              modal.style.pointerEvents = '';
            }
            hasVisibleModal = true;
          }
        });

        if (!hasVisibleModal) {
          const root = document.getElementById('root');
          if (root) {
            if (root.getAttribute('aria-hidden') === 'true') {
              root.removeAttribute('aria-hidden');
            }
            if (root.hasAttribute('inert')) {
              root.removeAttribute('inert');
            }
          }
          if (document.body.style.pointerEvents === 'none') {
            document.body.style.pointerEvents = '';
          }
          if (document.documentElement.style.pointerEvents === 'none') {
            document.documentElement.style.pointerEvents = '';
          }
          if (document.body.style.overflow === 'hidden') {
            document.body.style.overflow = '';
            document.body.style.paddingRight = '';
          }
        }

        if (document.activeElement && !document.body.contains(document.activeElement)) {
          document.activeElement.blur?.();
        }
      } catch {
        // ignore DOM access errors
      }
    };

    const handlePause = () => {
      wasBackgrounded = true;
      resetSafeConfetti();
      releaseStuckPointers();
    };

    const handleResume = () => {
      const now = Date.now();
      if (now - lastResumeTs < 400) return;
      lastResumeTs = now;
      notifyNativeAppResumed();
      resetSafeConfetti();
      releaseStuckPointers();
      healStuckOverlaysAndLocks();
      if (healTimer) clearTimeout(healTimer);
      healTimer = setTimeout(healStuckOverlaysAndLocks, 260);

      if (wasBackgrounded) {
        wasBackgrounded = false;
        if (now - lastUpdateCheckTs >= 5000) {
          lastUpdateCheckTs = now;
          checkOtaUpdate().then((res) => {
            if (active && res?.status === 'ready' && res.applyNow) {
              setOtaUpdateInfo({
                applyNow: res.applyNow,
                appVersion: res.appVersion || null,
                size: res.size || null,
                version: res.version || null,
              });
            }
          });
          checkForApkUpdate().then((info) => {
            if (active && info && info.versionKey !== dismissedApkSessionRef.current) {
              setApkUpdateInfo(info);
            }
          });
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handlePause();
      } else {
        handleResume();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('pause', handlePause);
    document.addEventListener('resume', handleResume);
    window.addEventListener('pageshow', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      active = false;
      if (healTimer) clearTimeout(healTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('pause', handlePause);
      document.removeEventListener('resume', handleResume);
      window.removeEventListener('pageshow', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setUserDisplayName('');
      return;
    }
    const unsubscribe = onSnapshot(doc(db, 'users', user.uid), (doc) => {
      if (doc.exists() && doc.data().displayName) {
        setUserDisplayName(doc.data().displayName);
      }
    });
    return () => unsubscribe();
  }, [user]);

  const NAV_CONFIG = {
    'home': { label: 'Aufgaben', icon: <AssignmentIcon /> },
    'shopping': { label: 'Einkaufsliste', icon: <ShoppingCartIcon /> },
    ...(enableReadingFeature !== false ? { 'reading-speed': { label: 'Lesen', icon: <MenuBookIcon /> } } : {}),
    'settings': { label: 'Einstellungen', icon: <SettingsIcon /> },
  };

  useEffect(() => {
    if (!isLoading && enableReadingFeature === false && currentView === 'reading-speed') {
      setCurrentView('home');
    }
  }, [isLoading, enableReadingFeature, currentView]);

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);

  const renderContent = () => {
    switch (currentView) {
      case 'home':
        return <TaskGrid view="all" />;
      case 'past-review':
        return <PastReview />;
      case 'create':
        return <TaskCreator />;
      case 'reading-speed':
        return <ReadingSpeed />;
      case 'categories':
        return <CategoriesManager />;
      case 'settings':
        return <Settings />;
      case 'shopping':
        return <ShoppingList />;
      default:
        return <TaskGrid view="all" />;
    }
  };

  const getViewTitle = () => {
    switch (currentView) {
      case 'home': return 'Deine Aufgaben';
      case 'past-review': return 'Rückblick';
      case 'create': return 'Neue Aufgabe erstellen';
      case 'reading-speed': return 'Lesegeschwindigkeit';
      case 'categories': return 'Kategorien verwalten';
      case 'settings': return 'Einstellungen';
      case 'shopping': return 'Einkaufsliste';
      default: return 'Aufgabenliste';
    }
  };

  const activeUpdateType = apkUpdateInfo ? 'apk' : (otaUpdateInfo ? 'ota' : null);
  const otaSizeLabel = otaUpdateInfo?.size > 0
    ? `${(otaUpdateInfo.size / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : null;
  const otaVersionLabel = otaUpdateInfo?.appVersion
    ? (otaUpdateInfo.appVersion !== CURRENT_APP_VERSION
        ? `v${CURRENT_APP_VERSION} → v${otaUpdateInfo.appVersion}`
        : `v${otaUpdateInfo.appVersion} · Direktes Update`)
    : 'Direktes Update · ohne neue APK';

  const handleApplyOtaUpdate = async () => {
    if (!otaUpdateInfo?.applyNow || otaApplying) return;
    setOtaApplying(true);
    try {
      await otaUpdateInfo.applyNow();
    } catch (err) {
      console.warn('Applying OTA update failed:', err);
      setOtaApplying(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', height: '100dvh', overflow: 'hidden' }}>
      <NotificationManager />
      <Sidebar 
        currentView={currentView} 
        setCurrentView={setCurrentView} 
        isOpen={isSidebarOpen}
        toggleSidebar={toggleSidebar}
      />
      
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.default' }}>
        <AppBar
          position="static"
          color="transparent"
          elevation={0}
          sx={{
            bgcolor: 'background.default',
            color: 'text.primary',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Toolbar sx={{ minHeight: { xs: 60, sm: 68 }, px: { xs: 2, sm: 3.5 } }}>
            <Typography
              variant="h5"
              component="h1"
              sx={{
                flexGrow: 1,
                fontFamily: (t) => t.typography.h2.fontFamily,
                fontWeight: 700,
                fontSize: { xs: '1.35rem', sm: '1.5rem' },
                letterSpacing: '-0.02em',
                color: 'text.primary',
              }}
            >
              {getViewTitle()}
            </Typography>
            
            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 } }}>
              {user ? (
                <>
                  <IconButton 
                    color="inherit" 
                    onClick={() => setIsInvitationsModalOpen(true)}
                    sx={{
                      color: 'text.secondary',
                      '&:hover': {
                        bgcolor: (t) => t.palette.mode === 'dark' ? 'rgba(244,234,221,0.08)' : 'rgba(42,33,26,0.05)',
                        color: 'text.primary',
                      },
                    }}
                  >
                    <Badge badgeContent={pendingCount} color="error">
                      <NotificationsIcon fontSize="small" />
                    </Badge>
                  </IconButton>
                  <Box 
                    onClick={() => setIsProfileModalOpen(true)}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      px: { xs: 1.15, sm: 1.5 },
                      py: 0.65,
                      borderRadius: '10px',
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: 'divider',
                      color: 'text.primary',
                      cursor: 'pointer',
                      transition: 'background-color 0.2s ease, border-color 0.2s ease',
                      '&:hover': {
                        borderColor: 'primary.main',
                      },
                    }}
                  >
                    <AccountCircleIcon fontSize="small" sx={{ color: 'primary.main' }} />
                    <Typography variant="body2" fontWeight={500} sx={{ display: { xs: 'none', sm: 'block' }, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {userDisplayName || user.email}
                    </Typography>
                  </Box>
                </>
              ) : (
                <Button
                  variant="contained"
                  color="primary"
                  onClick={() => setIsAuthModalOpen(true)}
                  size="small"
                  sx={{ borderRadius: '10px', px: 2 }}
                >
                  Einloggen
                </Button>
              )}
            </Box>
          </Toolbar>
        </AppBar>
        
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            overflow: 'auto',
            px: { xs: 2, sm: 3.5 },
            pt: { xs: 2.5, sm: 3.5 },
            pb: { xs: 12, sm: 4 },
          }}
        >
          <Box sx={{ maxWidth: 1120, mx: 'auto', width: '100%' }}>
            <Suspense
              fallback={
                <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 10 }}>
                  <CircularProgress size={28} />
                </Box>
              }
            >
              {renderContent()}
            </Suspense>
          </Box>
        </Box>

        {/* Bottom Navigation for Mobile */}
        <Paper
          sx={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            display: { md: 'none' },
            zIndex: 1100,
            borderRadius: 0,
            bgcolor: (t) => t.palette.mode === 'dark' ? '#1C1815' : '#FFFDF9',
          }}
          elevation={0}
        >
          <BottomNavigation
            showLabels
            value={currentView}
            onChange={(event, newValue) => {
              setCurrentView(newValue);
            }}
          >
            {Object.entries(NAV_CONFIG).map(([itemId, nav]) => (
              <BottomNavigationAction key={itemId} disableRipple label={nav.label} value={itemId} icon={nav.icon} />
            ))}
          </BottomNavigation>
        </Paper>

        <AuthModal open={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
        <ProfileModal open={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
        <BookCompletionModal />
      
      <Dialog 
        open={isInvitationsModalOpen} 
        onClose={() => setIsInvitationsModalOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <Invitations 
          onClose={() => setIsInvitationsModalOpen(false)} 
          hasUpdate={hasUpdate}
          onClearUpdate={() => {
            localStorage.setItem('app_version', CURRENT_APP_VERSION);
            setHasUpdate(false);
          }}
        />
      </Dialog>

      <Dialog
        open={Boolean(activeUpdateType)}
        disableEscapeKeyDown
        onClose={(_, reason) => {
          if (reason === 'backdropClick' || reason === 'escapeKeyDown') return;
        }}
        maxWidth="xs"
        fullWidth
        sx={{ zIndex: 1450 }}
        slotProps={{
          backdrop: {
            sx: {
              backdropFilter: 'blur(6px)',
              backgroundColor: (t) =>
                t.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.5)',
            },
          },
          paper: {
            sx: {
              borderRadius: '22px',
              mx: 2,
              overflow: 'hidden',
              borderColor: (t) => alpha(t.palette.primary.main, 0.35),
            },
          },
        }}
      >
        {activeUpdateType === 'apk' && apkUpdateInfo && (
          <DialogContent sx={{ p: { xs: 3, sm: 3.5 }, textAlign: 'center' }}>
            <Box
              sx={{
                width: 60,
                height: 60,
                borderRadius: '14px',
                bgcolor: (t) => alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.2 : 0.12),
                border: '1px solid',
                borderColor: (t) => alpha(t.palette.primary.main, 0.3),
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mx: 'auto',
                mb: 2,
              }}
            >
              <SystemUpdateAltIcon sx={{ fontSize: 30 }} />
            </Box>

            <Typography
              variant="h6"
              fontWeight={700}
              sx={{ fontFamily: (t) => t.typography.h3.fontFamily, fontSize: '1.35rem', lineHeight: 1.25 }}
            >
              Neues APK-Update verfügbar
            </Typography>

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                mt: 1.25,
                px: 1.5,
                py: 0.45,
                borderRadius: '10px',
                bgcolor: 'background.surfaceVariant',
                color: 'text.primary',
                fontSize: '0.8rem',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              v{apkUpdateInfo.currentVersion} → {apkUpdateInfo.latestVersion || 'Neu'}
              {apkUpdateInfo.sizeLabel ? ` · ${apkUpdateInfo.sizeLabel}` : ''}
            </Box>

            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.75, mb: 3, lineHeight: 1.55 }}>
              Die neue APK-Version ist nötig, um einen reibungslosen Ablauf zu gewährleisten. Beim Drüberinstallieren bleiben deine Daten und dein Login vollständig erhalten.
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Button
                variant="contained"
                size="large"
                fullWidth
                startIcon={<DownloadIcon />}
                onClick={() => openExternalUrl(apkUpdateInfo.updateUrl)}
                sx={{ borderRadius: '10px', py: 1.25, fontWeight: 700 }}
              >
                Update im Browser laden
              </Button>
              <Button
                variant="text"
                size="small"
                fullWidth
                onClick={() => {
                  dismissedApkSessionRef.current = apkUpdateInfo.versionKey;
                  setApkUpdateInfo(null);
                }}
                sx={{ borderRadius: '10px', color: 'text.secondary', py: 0.75 }}
              >
                Später erinnern
              </Button>
            </Box>
          </DialogContent>
        )}

        {activeUpdateType === 'ota' && otaUpdateInfo && (
          <DialogContent sx={{ p: { xs: 3, sm: 3.5 }, textAlign: 'center' }}>
            <Box
              sx={{
                width: 60,
                height: 60,
                borderRadius: '14px',
                bgcolor: (t) => alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.2 : 0.12),
                border: '1px solid',
                borderColor: (t) => alpha(t.palette.primary.main, 0.3),
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mx: 'auto',
                mb: 2,
              }}
            >
              <SystemUpdateAltIcon sx={{ fontSize: 30 }} />
            </Box>

            <Typography
              variant="h6"
              fontWeight={700}
              sx={{ fontFamily: (t) => t.typography.h3.fontFamily, fontSize: '1.35rem', lineHeight: 1.25 }}
            >
              Neues App-Update bereit
            </Typography>

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                mt: 1.25,
                px: 1.5,
                py: 0.45,
                borderRadius: '10px',
                bgcolor: 'background.surfaceVariant',
                color: 'text.primary',
                fontSize: '0.8rem',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {otaVersionLabel}
              {otaSizeLabel ? ` · ${otaSizeLabel}` : ''}
            </Box>

            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.75, mb: 3, lineHeight: 1.55 }}>
              Das Update wurde bereits im Hintergrund geladen und ist startklar. Lade die App kurz neu, um alle Neuerungen direkt zu nutzen — eine neue APK ist nicht nötig.
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Button
                variant="contained"
                size="large"
                fullWidth
                disabled={otaApplying}
                startIcon={otaApplying ? <CircularProgress size={18} color="inherit" /> : <RefreshIcon />}
                onClick={handleApplyOtaUpdate}
                sx={{ borderRadius: '10px', py: 1.25, fontWeight: 700 }}
              >
                {otaApplying ? 'Wird geladen...' : 'Jetzt neu laden'}
              </Button>
              <Button
                variant="text"
                size="small"
                fullWidth
                disabled={otaApplying}
                onClick={() => setOtaUpdateInfo(null)}
                sx={{ borderRadius: '10px', color: 'text.secondary', py: 0.75 }}
              >
                Später erinnern
              </Button>
            </Box>
          </DialogContent>
        )}
      </Dialog>

        {snackbarInfo && (
          <Snackbar
            open={snackbarInfo.open}
            autoHideDuration={4000}
            onClose={closeSnackbar}
            message={snackbarInfo.message}
            sx={{ bottom: { xs: 84, md: 24 } }}
            action={
              snackbarInfo.onUndo ? (
                <Button
                  size="small"
                  sx={{
                    color: 'primary.main',
                    fontWeight: 700,
                    px: 1.5,
                    borderRadius: '10px',
                    '&:hover': { bgcolor: (t) => alpha(t.palette.primary.main, 0.14) },
                  }}
                  onClick={() => {
                    snackbarInfo.onUndo();
                    closeSnackbar();
                  }}
                >
                  Rückgängig
                </Button>
              ) : null
            }
          />
        )}
      </Box>
    </Box>
  );
}

function ThemeWrapper() {
  const { theme, accentColor } = useTaskContext();
  const muiTheme = React.useMemo(() => createAppTheme(theme, accentColor), [theme, accentColor]);
  const [shareSearch, setShareSearch] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('shelf') || params.get('s')) ? window.location.search : '';
  });

  useEffect(() => {
    const bgColor = theme === 'dark' ? '#171412' : '#FAF6F0';
    document.documentElement.style.backgroundColor = bgColor;
    document.body.style.backgroundColor = bgColor;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', bgColor);
  }, [theme]);

  const handleExitShare = () => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.delete('shelf');
      url.searchParams.delete('s');
      const cleaned = url.pathname + (url.search ? url.search : '') + url.hash;
      window.history.replaceState({}, '', cleaned || '/');
    }
    setShareSearch('');
  };

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      {shareSearch ? (
        <Suspense
          fallback={
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100dvh' }}>
              <CircularProgress size={28} />
            </Box>
          }
        >
          <SharedShelfView shareSearch={shareSearch} onClose={handleExitShare} />
        </Suspense>
      ) : (
        <MainApp />
      )}
    </ThemeProvider>
  );
}

function App() {
  return (
    <AuthProvider>
      <TaskProvider>
        <ThemeWrapper />
      </TaskProvider>
    </AuthProvider>
  );
}

export default App;
