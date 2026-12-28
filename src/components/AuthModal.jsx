import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Dialog, DialogTitle, DialogContent, TextField, Button, Typography, IconButton, Box, Alert, InputAdornment } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';

const AuthModal = ({ isOpen, open, onClose }) => {
  const { loginWithEmail, registerWithEmail, resetPassword } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const handleResetPassword = async () => {
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Gib oben zuerst deine E-Mail-Adresse ein.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(email.trim());
      setNotice('Falls es zu dieser Adresse ein Konto gibt, ist eine E-Mail mit einem Link zum Zurücksetzen unterwegs. Schau auch im Spam-Ordner nach.');
    } catch (err) {
      console.error(err);
      setError(err.code === 'auth/invalid-email'
        ? 'Das ist keine gültige E-Mail-Adresse.'
        : 'Die E-Mail konnte nicht verschickt werden. Bitte versuche es später erneut.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);

    try {
      if (isLogin) {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail(email, password);
      }
      onClose(); // Schließen bei Erfolg
    } catch (err) {
      console.error(err);
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        setError('Falsche E-Mail oder falsches Passwort.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('Diese E-Mail wird bereits verwendet.');
      } else if (err.code === 'auth/weak-password') {
        setError('Das Passwort muss mindestens 6 Zeichen lang sein.');
      } else {
        setError('Ein Fehler ist aufgetreten. Bitte versuche es später erneut.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen || open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ textAlign: 'center', fontWeight: 'bold' }}>
        {isLogin ? 'Anmelden' : 'Registrieren'}
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={{
            position: 'absolute',
            right: 8,
            top: 8,
            color: (theme) => theme.palette.grey[500],
          }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Box component="form" onSubmit={handleSubmit} sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          
          {error && (
            <Alert severity="error">{error}</Alert>
          )}
          {notice && (
            <Alert severity="success">{notice}</Alert>
          )}

          <TextField
            margin="normal"
            required
            fullWidth
            label="E-Mail Adresse"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <EmailOutlinedIcon />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            margin="normal"
            required
            fullWidth
            label="Passwort"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            slotProps={{
              htmlInput: { minLength: 6 },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <LockOutlinedIcon />
                  </InputAdornment>
                ),
              },
            }}
          />
          {isLogin && (
            <Button
              variant="text"
              size="small"
              disabled={loading}
              onClick={handleResetPassword}
              sx={{ alignSelf: 'flex-end', mt: -1, textTransform: 'none' }}
            >
              Passwort vergessen?
            </Button>
          )}

          <Button
            type="submit"
            fullWidth
            variant="contained"
            disabled={loading}
            size="large"
            sx={{ mt: 2, mb: 2 }}
          >
            {loading ? 'Bitte warten...' : (isLogin ? 'Einloggen' : 'Account erstellen')}
          </Button>

          <Box sx={{ textAlign: 'center', mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {isLogin ? "Noch keinen Account? " : "Bereits einen Account? "}
              <Button 
                variant="text" 
                onClick={() => { setIsLogin(!isLogin); setError(''); setNotice(''); }}
                sx={{ textTransform: 'none', fontWeight: 'bold' }}
              >
                {isLogin ? 'Hier registrieren' : 'Hier anmelden'}
              </Button>
            </Typography>
          </Box>
        </Box>
      </DialogContent>
    </Dialog>
  );
};

export default AuthModal;
