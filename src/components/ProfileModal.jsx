import { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Typography, CircularProgress, Box } from '@mui/material';
import LogoutIcon from '@mui/icons-material/Logout';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const ProfileModal = ({ open, onClose }) => {
  const { user, logout } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (open && user) {
      const loadProfile = async () => {
        setIsLoading(true);
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists() && userDoc.data().displayName) {
            setDisplayName(userDoc.data().displayName);
          } else {
            setDisplayName('');
          }
        } catch (err) {
          console.error('Fehler beim Laden des Profils:', err);
        }
        setIsLoading(false);
      };
      loadProfile();
    }
  }, [open, user]);

  const handleSave = async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      await setDoc(doc(db, 'users', user.uid), {
        email: user.email,
        uid: user.uid,
        displayName: displayName.trim()
      }, { merge: true });
      onClose();
    } catch (err) {
      console.error('Fehler beim Speichern des Profils:', err);
    }
    setIsLoading(false);
  };

  const handleLogout = async () => {
    onClose();
    await logout();
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Profil &amp; Konto</DialogTitle>
      <DialogContent>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : (
          <>
            {user?.email && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5, mt: 0.5 }}>
                Angemeldet als <strong>{user.email}</strong>
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Lege einen Anzeigenamen fest. Dieser Name wird anstelle deiner E-Mail-Adresse für andere Nutzer angezeigt.
            </Typography>
            <TextField
              label="Anzeigename"
              fullWidth
              size="small"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="z.B. Alex"
              autoFocus
            />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2.5 }}>
        <Button
          color="error"
          size="small"
          startIcon={<LogoutIcon fontSize="small" />}
          onClick={handleLogout}
          disabled={isLoading}
          sx={{ borderRadius: 9999 }}
        >
          Abmelden
        </Button>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button onClick={onClose} disabled={isLoading} sx={{ borderRadius: 9999 }}>Abbrechen</Button>
          <Button onClick={handleSave} variant="contained" disabled={isLoading} sx={{ borderRadius: 9999, px: 2.5 }}>Speichern</Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default ProfileModal;
