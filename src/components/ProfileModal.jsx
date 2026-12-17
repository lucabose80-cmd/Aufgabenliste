import { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Typography, Box } from '@mui/material';
import LogoutIcon from '@mui/icons-material/Logout';
import { useAuth } from '../context/AuthContext';
import { useTaskContext } from '../context/TaskContext';
import { db, commitFirestoreWrite } from '../firebase';
import { doc, setDoc } from 'firebase/firestore';

const ProfileModalBody = ({ user, initialDisplayName, logout, onClose }) => {
  const [displayName, setDisplayName] = useState(initialDisplayName || '');

  const handleSave = () => {
    if (!user) return;
    commitFirestoreWrite(
      setDoc(doc(db, 'users', user.uid), {
        email: user.email,
        uid: user.uid,
        displayName: displayName.trim()
      }, { merge: true })
    );
    onClose();
  };

  const handleLogout = async () => {
    onClose();
    await logout();
  };

  return (
    <>
      <DialogTitle>Profil &amp; Konto</DialogTitle>
      <DialogContent>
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
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2.5 }}>
        <Button
          color="error"
          size="small"
          startIcon={<LogoutIcon fontSize="small" />}
          onClick={handleLogout}
          sx={{ borderRadius: '10px' }}
        >
          Abmelden
        </Button>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button onClick={onClose} sx={{ borderRadius: '10px' }}>Abbrechen</Button>
          <Button onClick={handleSave} variant="contained" sx={{ borderRadius: '10px', px: 2.5 }}>Speichern</Button>
        </Box>
      </DialogActions>
    </>
  );
};

const ProfileModal = ({ open, onClose }) => {
  const { user, logout } = useAuth();
  const { userDisplayName } = useTaskContext();

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      {open && (
        <ProfileModalBody
          key={`${user?.uid || 'anon'}-${userDisplayName || ''}`}
          user={user}
          initialDisplayName={userDisplayName}
          logout={logout}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
};

export default ProfileModal;
