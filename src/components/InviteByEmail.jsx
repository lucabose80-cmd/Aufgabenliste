import { useState } from 'react';
import { Box, Button, TextField } from '@mui/material';
import { useAuth } from '../context/AuthContext';
import { addContactByEmail } from '../utils/userDirectory';

// Not a <form>: it is also used inside the task form.
const InviteByEmail = ({ onFound, buttonLabel = 'Einladen' }) => {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  const handleSearch = async () => {
    if (!user || !email.trim() || isSearching) return;
    setIsSearching(true);
    const result = await addContactByEmail(user, email);
    setIsSearching(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setEmail('');
    setError('');
    onFound(result.uid);
  };

  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
      <TextField
        type="email"
        size="small"
        fullWidth
        label="Per E-Mail einladen"
        value={email}
        error={Boolean(error)}
        helperText={error}
        onChange={(e) => {
          setEmail(e.target.value);
          setError('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleSearch();
          }
        }}
      />
      <Button
        variant="outlined"
        onClick={handleSearch}
        disabled={!email.trim() || isSearching}
        sx={{ height: 40, whiteSpace: 'nowrap', borderRadius: '10px' }}
      >
        {buttonLabel}
      </Button>
    </Box>
  );
};

export default InviteByEmail;
