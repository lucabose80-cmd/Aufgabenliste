import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, doc, setDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, updateDoc, where, getDocs, arrayUnion, arrayRemove, writeBatch } from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  Box, Typography, TextField, Button, IconButton, Select, MenuItem,
  CircularProgress, Divider, Checkbox, Dialog, DialogTitle, DialogContent,
  DialogActions, Chip, Avatar, Tooltip, Collapse, Paper, InputBase
} from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { startOfWeek, parseISO } from 'date-fns';

import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, DragOverlay, useDroppable
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  verticalListSortingStrategy, useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const UNITS = ['x', 'kg', 'g', 'L', 'ml', 'Pkg.'];

function SortableItem({ item, toggleItem, deleteItem, adjustQuantity }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, data: item });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.25 : 1,
  };

  const quantityLabel = item.quantity && item.quantity !== '1' && item.unit === 'x'
    ? `${item.quantity}× `
    : item.quantity && item.unit !== 'x'
    ? `${item.quantity} ${item.unit} `
    : '';

  return (
    <Box
      ref={setNodeRef}
      style={style}
      sx={{
        display: 'flex',
        alignItems: 'center',
        px: 2,
        py: 1.1,
        gap: 1.1,
        transition: 'background-color 0.15s ease',
        '&:hover': {
          bgcolor: (t) => t.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
        },
        '&:hover .delete-btn': { opacity: 1 },
      }}
    >
      {/* Drag handle */}
      <Box
        {...attributes}
        {...listeners}
        sx={{ color: 'text.disabled', cursor: 'grab', touchAction: 'none', display: 'flex', flexShrink: 0 }}
      >
        <DragIndicatorIcon sx={{ fontSize: 18 }} />
      </Box>

      {/* Checkbox */}
      <Checkbox
        checked={item.completed}
        onChange={() => toggleItem && toggleItem(item.id, item.completed)}
        size="small"
        icon={<RadioButtonUncheckedIcon sx={{ fontSize: 20, color: 'text.secondary', opacity: 0.7 }} />}
        checkedIcon={<CheckCircleIcon sx={{ fontSize: 20, color: 'success.main' }} />}
        sx={{ p: 0.25 }}
      />

      {/* Text */}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{
            fontSize: '0.92rem',
            textDecoration: item.completed ? 'line-through' : 'none',
            color: item.completed ? 'text.secondary' : 'text.primary',
            fontWeight: item.completed ? 400 : 500,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {quantityLabel && (
            <Typography component="span" variant="caption" sx={{ color: 'primary.main', fontWeight: 700, mr: 0.75, fontSize: '0.8rem' }}>
              {quantityLabel}
            </Typography>
          )}
          {item.text}
        </Typography>
        {item.completed && item.completedBy && (
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
            ✓ {item.completedBy}
          </Typography>
        )}
      </Box>

      {/* Compact inline +/- quantity stepper */}
      {!item.completed && adjustQuantity && (
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            borderRadius: 9999,
            bgcolor: 'background.surfaceVariant',
            px: 0.25,
            py: 0.1,
            flexShrink: 0,
          }}
        >
          <Box
            component="button"
            type="button"
            aria-label="Menge verringern"
            onClick={(e) => {
              e.stopPropagation();
              adjustQuantity(item, -1);
            }}
            sx={{
              border: 'none',
              bgcolor: 'transparent',
              color: 'text.secondary',
              width: 24,
              height: 24,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '0.9rem',
              fontWeight: 700,
              lineHeight: 1,
              '&:hover': { color: 'text.primary' },
            }}
          >
            −
          </Box>
          <Box
            component="button"
            type="button"
            aria-label="Menge erhöhen"
            onClick={(e) => {
              e.stopPropagation();
              adjustQuantity(item, 1);
            }}
            sx={{
              border: 'none',
              bgcolor: 'transparent',
              color: 'primary.main',
              width: 24,
              height: 24,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '0.9rem',
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            +
          </Box>
        </Box>
      )}

      {/* Delete */}
      <IconButton
        className="delete-btn"
        size="small"
        onClick={() => deleteItem && deleteItem(item.id)}
        sx={{
          opacity: { xs: 0.55, md: 0 },
          transition: 'opacity 0.15s ease, color 0.15s ease',
          color: 'text.secondary',
          '&:hover': { color: 'error.main' },
          flexShrink: 0,
        }}
      >
        <DeleteIcon sx={{ fontSize: 17 }} />
      </IconButton>
    </Box>
  );
}

function CategorySection({ id, title, items, toggleItem, deleteItem, adjustQuantity, accent }) {
  const { setNodeRef } = useDroppable({ id });

  return (
    <Box>
      {/* Section label matching TaskGrid category headers */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 0.5, mb: 1.25 }}>
        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: accent, flexShrink: 0 }} />
        <Typography variant="subtitle1" sx={{ color: 'text.primary', fontWeight: 700, letterSpacing: '-0.01em' }}>
          {title}
        </Typography>
        <Box
          sx={{
            px: 1,
            py: 0.15,
            borderRadius: 9999,
            bgcolor: 'background.surfaceVariant',
            color: 'text.secondary',
            fontSize: '0.72rem',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {items.length}
        </Box>
      </Box>

      {/* Items */}
      <Box
        sx={{
          bgcolor: 'background.paper',
          borderRadius: '20px',
          overflow: 'hidden',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          <Box ref={setNodeRef} sx={{ minHeight: 52 }}>
            {items.map((item, index) => (
              <React.Fragment key={item.id}>
                <SortableItem item={item} toggleItem={toggleItem} deleteItem={deleteItem} adjustQuantity={adjustQuantity} />
                {index < items.length - 1 && <Divider sx={{ mx: 2 }} />}
              </React.Fragment>
            ))}
            {items.length === 0 && (
              <Box sx={{ px: 2.5, py: 2 }}>
                <Typography variant="body2" color="text.secondary">Noch nichts hier</Typography>
              </Box>
            )}
          </Box>
        </SortableContext>
      </Box>
    </Box>
  );
}

const ShoppingList = () => {
  const { user } = useAuth();
  const theme = useTheme();

  const [allLists, setAllLists] = useState([]);
  const [activeListId, setActiveListId] = useState('');
  const activeList = allLists.find(l => l.id === activeListId);

  const [items, setItems] = useState([]);
  const [newItemText, setNewItemText] = useState('');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newUnit, setNewUnit] = useState('x');
  const [newCategory, setNewCategory] = useState('daily');

  const [allUsersDB, setAllUsersDB] = useState([]);
  const [selectedUserToInvite, setSelectedUserToInvite] = useState('');
  const [isListLoading, setIsListLoading] = useState(true);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showMeta, setShowMeta] = useState(false);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [clearCompletedOpen, setClearCompletedOpen] = useState(false);

  const [activeDragId, setActiveDragId] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    if (!user) { setAllLists([]); setActiveListId(''); setIsListLoading(false); return; }
    const q = query(collection(db, 'shared_lists'), where('members', 'array-contains', user.uid));
    return onSnapshot(q, (snap) => {
      const lists = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllLists(lists);
      if (lists.length > 0 && (!activeListId || !lists.find(l => l.id === activeListId))) {
        setActiveListId(lists[0].id);
      } else if (lists.length === 0) {
        setActiveListId('');
      }
      setIsListLoading(false);
    });
  }, [user, activeListId]);

  useEffect(() => {
    if (!user || !activeList) return;
    getDocs(collection(db, 'users')).then(snap => {
      const list = snap.docs.map(d => d.data());
      setAllUsersDB(list);
      const invitable = list.filter(u => u.uid !== user.uid && !activeList.members?.includes(u.uid));
      if (invitable.length > 0) setSelectedUserToInvite(invitable[0].uid);
    }).catch(() => {});
  }, [user, activeList]);

  useEffect(() => {
    if (!user || !activeList) { setItems([]); return; }
    const q = query(collection(db, 'shared_lists', activeList.id, 'items'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
      const loaded = [];
      snap.docs.forEach(d => {
        const item = { id: d.id, ...d.data() };
        if (item.completed && item.completedAt && parseISO(item.completedAt) < weekStart) {
          deleteDoc(doc(db, 'shared_lists', activeList.id, 'items', item.id));
        } else {
          loaded.push(item);
        }
      });
      setItems(loaded);
      setIsListLoading(false);
    });
  }, [user, activeList]);

  const handleCreateList = async () => {
    if (!user || !newListName.trim()) return;
    const id = uuidv4();
    await setDoc(doc(db, 'shared_lists', id), { name: newListName.trim(), createdBy: user.uid, createdAt: serverTimestamp(), members: [user.uid] });
    setActiveListId(id);
    setIsCreateModalOpen(false);
    setNewListName('');
  };

  const handleInviteUser = async () => {
    if (!selectedUserToInvite || !activeList) return;
    await updateDoc(doc(db, 'shared_lists', activeList.id), { pendingMembers: arrayUnion(selectedUserToInvite) });
    setSelectedUserToInvite('');
  };

  const handleLeaveList = async () => {
    if (!user || !activeList) return;
    if (confirm('Liste wirklich verlassen?')) {
      await updateDoc(doc(db, 'shared_lists', activeList.id), { members: arrayRemove(user.uid) });
    }
  };

  const addItemToList = async (text, quantity = '1', unit = 'x', category = 'daily') => {
    const cleanText = (text || '').trim();
    if (!cleanText || !user || !activeList) return;
    let myName = user.email;
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('uid', '==', user.uid)));
      if (!snap.empty && snap.docs[0].data().displayName) myName = snap.docs[0].data().displayName;
    } catch {}
    const catItems = items.filter(i => (i.category || 'daily') === category);
    const maxOrder = catItems.reduce((m, i) => Math.max(m, i.order || 0), 0);
    const id = uuidv4();
    await setDoc(doc(db, 'shared_lists', activeList.id, 'items', id), {
      text: cleanText,
      quantity: (quantity || '1').toString().trim() || '1',
      unit: unit || 'x',
      completed: false,
      createdAt: serverTimestamp(),
      addedBy: myName,
      category,
      order: maxOrder + 10
    });

    // Track frequency for "Häufig gekauft" quick-add chips
    try {
      const key = cleanText.toLowerCase().replace(/[.#$/\[\]]/g, '_');
      const existingFreq = activeList.frequentItems || {};
      const prev = existingFreq[key];
      await setDoc(
        doc(db, 'shared_lists', activeList.id),
        {
          frequentItems: {
            [key]: {
              text: cleanText,
              count: (prev?.count || 0) + 1,
              category,
              unit: unit || 'x',
              quantity: (quantity || '1').toString().trim() || '1',
              lastUsed: new Date().toISOString(),
            },
          },
        },
        { merge: true }
      );
    } catch {}
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!newItemText.trim() || !user || !activeList) return;
    await addItemToList(newItemText, newQuantity, newUnit, newCategory);
    setNewItemText('');
    setNewQuantity('1');
  };

  const toggleItem = async (id, currentStatus) => {
    if (!user || !activeList) return;
    let myName = user.displayName || user.email || 'Unbekannt';
    const me = allUsersDB.find(u => u.uid === user.uid);
    if (me?.displayName) myName = me.displayName;
    const updateData = { completed: !currentStatus };
    if (!currentStatus) {
      updateData.completedAt = new Date().toISOString();
      updateData.completedBy = myName;
      const remaining = items.filter(i => !i.completed && i.id !== id);
      if (remaining.length === 0 && items.length > 0) {
        fetch('/api/shopping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listName: activeList.name, completedByUid: user.uid }) }).catch(() => {});
      }
    } else {
      updateData.completedAt = null;
      updateData.completedBy = null;
    }
    await updateDoc(doc(db, 'shared_lists', activeList.id, 'items', id), updateData);
  };

  const deleteItem = async (id) => {
    if (!user || !activeList) return;
    await deleteDoc(doc(db, 'shared_lists', activeList.id, 'items', id));
  };

  const adjustQuantity = async (item, direction) => {
    if (!user || !activeList || !item) return;
    const unit = item.unit || 'x';
    const current = parseFloat(String(item.quantity || '1').replace(',', '.')) || 1;
    const step = (unit === 'g' || unit === 'ml') ? 100 : (unit === 'kg' || unit === 'L') ? 0.5 : 1;
    const minVal = (unit === 'g' || unit === 'ml') ? 50 : (unit === 'kg' || unit === 'L') ? 0.5 : 1;
    const nextRaw = Math.max(minVal, Math.round((current + direction * step) * 100) / 100);
    if (nextRaw === current) return;
    await updateDoc(doc(db, 'shared_lists', activeList.id, 'items', item.id), {
      quantity: String(nextRaw),
    });
  };

  const handleClearCompleted = async () => {
    if (!user || !activeList || completedItems.length === 0) return;
    const batch = writeBatch(db);
    completedItems.forEach((item) => {
      batch.delete(doc(db, 'shared_lists', activeList.id, 'items', item.id));
    });
    await batch.commit().catch(console.error);
    setClearCompletedOpen(false);
    setShowCompleted(false);
  };

  const dailyItems = items.filter(i => (i.category || 'daily') === 'daily' && !i.completed).sort((a, b) => (a.order || 0) - (b.order || 0));
  const generalItems = items.filter(i => i.category === 'general' && !i.completed).sort((a, b) => (a.order || 0) - (b.order || 0));
  const completedItems = items.filter(i => i.completed);

  const handleDragEnd = async ({ active, over }) => {
    setActiveDragId(null);
    if (!over) return;
    const activeItem = items.find(i => i.id === active.id);
    if (!activeItem) return;
    const overItem = items.find(i => i.id === over.id);
    const isOverContainer = over.id === 'daily-container' || over.id === 'general-container';
    let targetCategory = activeItem.category || 'daily';
    if (isOverContainer) targetCategory = over.id === 'daily-container' ? 'daily' : 'general';
    else if (overItem) targetCategory = overItem.category || 'daily';
    let list = targetCategory === 'daily' ? [...dailyItems] : [...generalItems];
    const activeIndex = list.findIndex(i => i.id === active.id);
    if ((activeItem.category || 'daily') !== targetCategory) {
      const overIndex = list.findIndex(i => i.id === over.id);
      overIndex !== -1 ? list.splice(overIndex, 0, activeItem) : list.push(activeItem);
    } else {
      if (active.id === over.id) return;
      const overIndex = list.findIndex(i => i.id === over.id);
      if (activeIndex !== -1 && overIndex !== -1) list = arrayMove(list, activeIndex, overIndex);
    }
    const batch = writeBatch(db);
    list.forEach((item, index) => {
      batch.update(doc(db, 'shared_lists', activeList.id, 'items', item.id), { order: index * 10, category: targetCategory });
    });
    await batch.commit().catch(console.error);
  };

  if (!user) return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, mt: 8, color: 'text.secondary' }}>
      <ShoppingCartIcon sx={{ fontSize: 48 }} />
      <Typography>Einloggen um die Einkaufsliste zu nutzen.</Typography>
    </Box>
  );

  if (isListLoading) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>;

  const invitableUsers = allUsersDB.filter(u => u.uid !== user.uid && !activeList?.members?.includes(u.uid));

  const isDark = theme.palette.mode === 'dark';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0, pb: 14, maxWidth: 680, mx: 'auto' }}>

      {/* ── Top bar: list selector ── */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 3,
          px: 2,
          py: 1,
          borderRadius: '20px',
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Select
          value={activeListId}
          onChange={(e) => setActiveListId(e.target.value)}
          size="small"
          displayEmpty
          variant="standard"
          disableUnderline
          sx={{ fontWeight: 700, fontSize: '1.05rem', flex: 1, '.MuiSelect-select': { py: 0.25 } }}
        >
          {allLists.length === 0 && <MenuItem value="" disabled>Keine Listen</MenuItem>}
          {allLists.map(l => <MenuItem key={l.id} value={l.id}>{l.name || 'Einkaufsliste'}</MenuItem>)}
        </Select>

        <Tooltip title="Neue Liste erstellen">
          <IconButton
            size="small"
            onClick={() => setIsCreateModalOpen(true)}
            sx={{ bgcolor: 'background.surfaceVariant', '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.14), color: 'primary.main' } }}
          >
            <AddIcon fontSize="small" />
          </IconButton>
        </Tooltip>

        {activeList && (
          <Tooltip title="Details & Mitglieder">
            <IconButton
              size="small"
              onClick={() => setShowMeta(v => !v)}
              sx={{
                bgcolor: showMeta ? alpha(theme.palette.primary.main, 0.14) : 'background.surfaceVariant',
                color: showMeta ? 'primary.main' : 'text.secondary',
              }}
            >
              {showMeta ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* ── Collapsible meta panel ── */}
      <Collapse in={showMeta && !!activeList}>
        <Box sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '20px', p: 2.5, mb: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Members */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {activeList?.members?.map(uid => {
              const u = allUsersDB.find(x => x.uid === uid);
              const label = uid === user.uid ? 'Du' : (u?.displayName || u?.email || '?');
              return (
                <Chip
                  key={uid}
                  avatar={<Avatar sx={{ bgcolor: uid === user.uid ? 'primary.main' : 'grey.500', fontSize: '0.7rem', width: 22, height: 22 }}>{label[0]}</Avatar>}
                  label={label}
                  size="small"
                  variant={uid === user.uid ? 'filled' : 'outlined'}
                  color={uid === user.uid ? 'primary' : 'default'}
                />
              );
            })}
          </Box>

          {/* Invite row */}
          {invitableUsers.length > 0 && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <PersonAddIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
              <Select value={selectedUserToInvite} onChange={(e) => setSelectedUserToInvite(e.target.value)} size="small" sx={{ flex: 1, fontSize: '0.85rem' }}>
                {invitableUsers.map(u => <MenuItem key={u.uid} value={u.uid}>{u.displayName || u.email}</MenuItem>)}
              </Select>
              <Button variant="contained" size="small" onClick={handleInviteUser} sx={{ whiteSpace: 'nowrap' }}>Einladen</Button>
            </Box>
          )}

          <Button variant="text" color="error" size="small" onClick={handleLeaveList} sx={{ alignSelf: 'flex-start', fontSize: '0.78rem', px: 1 }}>
            Liste verlassen
          </Button>
        </Box>
      </Collapse>

      {!activeList ? (
        <Box sx={{ textAlign: 'center', mt: 8, color: 'text.secondary', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <ShoppingCartIcon sx={{ fontSize: 48, opacity: 0.5 }} />
          <Typography>Keine aktive Liste. Erstelle eine neue!</Typography>
        </Box>
      ) : (
        <>
          {/* Schnell-Chips: Häufig gekauft */}
          {(() => {
            const openTextSet = new Set(
              items.filter(i => !i.completed).map(i => (i.text || '').trim().toLowerCase())
            );
            const freqMap = activeList.frequentItems || {};
            let suggestions = Object.values(freqMap)
              .filter(entry => entry?.text && !openTextSet.has(entry.text.trim().toLowerCase()))
              .sort((a, b) => (b.count || 0) - (a.count || 0))
              .slice(0, 8);

            // Seed from recently completed items if frequentItems is still empty
            if (suggestions.length === 0 && completedItems.length > 0) {
              const seen = new Set();
              suggestions = completedItems
                .filter(i => {
                  const k = (i.text || '').trim().toLowerCase();
                  if (!k || openTextSet.has(k) || seen.has(k)) return false;
                  seen.add(k);
                  return true;
                })
                .slice(0, 8)
                .map(i => ({ text: i.text, category: i.category || 'daily', unit: i.unit || 'x', quantity: i.quantity || '1' }));
            }

            if (suggestions.length === 0) return null;

            return (
              <Box sx={{ mb: 2.5 }}>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  fontWeight={700}
                  sx={{ display: 'block', mb: 1, px: 0.5, textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.68rem' }}
                >
                  Häufig gekauft
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.85, flexWrap: 'wrap' }}>
                  {suggestions.map((entry) => (
                    <Box
                      key={entry.text}
                      onClick={() => addItemToList(entry.text, entry.quantity || '1', entry.unit || 'x', entry.category || 'daily')}
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.5,
                        px: 1.4,
                        py: 0.55,
                        borderRadius: 9999,
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        color: 'text.primary',
                        fontSize: '0.78rem',
                        fontWeight: 500,
                        cursor: 'pointer',
                        userSelect: 'none',
                        transition: 'border-color 0.15s ease, background-color 0.15s ease, transform 0.1s ease',
                        '&:hover': {
                          borderColor: 'primary.main',
                          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
                        },
                        '&:active': { transform: 'scale(0.95)' },
                      }}
                    >
                      <AddIcon sx={{ fontSize: 14, color: 'primary.main' }} />
                      {entry.text}
                    </Box>
                  ))}
                </Box>
              </Box>
            );
          })()}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={(e) => setActiveDragId(e.active.id)}
            onDragEnd={handleDragEnd}
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <CategorySection id="daily-container" title="Täglicher Einkauf" items={dailyItems} toggleItem={toggleItem} deleteItem={deleteItem} adjustQuantity={adjustQuantity} accent={theme.palette.primary.main} />
              <CategorySection id="general-container" title="Allgemein" items={generalItems} toggleItem={toggleItem} deleteItem={deleteItem} adjustQuantity={adjustQuantity} accent={theme.palette.secondary.main} />
            </Box>

            <DragOverlay>
              {activeDragId && (
                <Box sx={{ bgcolor: 'background.paper', boxShadow: 6, borderRadius: '16px', border: '1px solid', borderColor: 'primary.main', px: 1.5, py: 0.75 }}>
                  <SortableItem item={items.find(i => i.id === activeDragId)} />
                </Box>
              )}
            </DragOverlay>
          </DndContext>

          {/* Erledigte */}
          <Box sx={{ mt: 2.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Box
                onClick={() => setShowCompleted(v => !v)}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 1,
                  cursor: 'pointer',
                  userSelect: 'none',
                  px: 1.5,
                  py: 0.75,
                  borderRadius: 9999,
                  bgcolor: 'background.surfaceVariant',
                  color: 'text.secondary',
                  '&:hover': { color: 'text.primary' },
                }}
              >
                {showCompleted ? <VisibilityOffIcon sx={{ fontSize: 16 }} /> : <CheckCircleIcon sx={{ fontSize: 16 }} />}
                <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8rem' }}>
                  {completedItems.length} erledigt {showCompleted ? 'ausblenden' : 'anzeigen'}
                </Typography>
              </Box>
              {completedItems.length > 0 && (
                <Button
                  size="small"
                  color="error"
                  startIcon={<DeleteIcon sx={{ fontSize: 15 }} />}
                  onClick={() => setClearCompletedOpen(true)}
                  sx={{ borderRadius: 9999, fontSize: '0.76rem', px: 1.25, py: 0.45 }}
                >
                  Erledigte leeren
                </Button>
              )}
            </Box>

            <Dialog open={clearCompletedOpen} onClose={() => setClearCompletedOpen(false)} maxWidth="xs" fullWidth>
              <DialogTitle sx={{ fontWeight: 700 }}>Erledigte Artikel leeren?</DialogTitle>
              <DialogContent>
                <Typography variant="body2" color="text.secondary">
                  Alle {completedItems.length} abgehakten Artikel werden aus dieser Liste entfernt. Deine „Häufig gekauft“-Vorschläge bleiben erhalten.
                </Typography>
              </DialogContent>
              <DialogActions sx={{ px: 3, pb: 2.5 }}>
                <Button onClick={() => setClearCompletedOpen(false)} sx={{ borderRadius: 9999 }}>
                  Abbrechen
                </Button>
                <Button variant="contained" color="error" onClick={handleClearCompleted} sx={{ borderRadius: 9999, px: 2.5 }}>
                  Leeren
                </Button>
              </DialogActions>
            </Dialog>

            <Collapse in={showCompleted}>
              <Box sx={{ mt: 1.5, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '20px', overflow: 'hidden', opacity: 0.75 }}>
                {completedItems.map((item, i) => (
                  <React.Fragment key={item.id}>
                    <Box sx={{ display: 'flex', alignItems: 'center', px: 2, py: 1, gap: 1.25 }}>
                      <Checkbox
                        checked
                        size="small"
                        onChange={() => toggleItem(item.id, true)}
                        icon={<RadioButtonUncheckedIcon sx={{ fontSize: 20 }} />}
                        checkedIcon={<CheckCircleIcon sx={{ fontSize: 20, color: 'success.main' }} />}
                        sx={{ p: 0.25 }}
                      />
                      <Typography variant="body2" sx={{ flex: 1, textDecoration: 'line-through', color: 'text.secondary', fontSize: '0.88rem' }}>
                        {item.quantity && item.quantity !== '1' && item.unit === 'x' ? `${item.quantity}× ` : ''}
                        {item.quantity && item.unit !== 'x' ? `${item.quantity} ${item.unit} ` : ''}
                        {item.text}
                      </Typography>
                      <IconButton size="small" onClick={() => deleteItem(item.id)} sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}>
                        <DeleteIcon sx={{ fontSize: 17 }} />
                      </IconButton>
                    </Box>
                    {i < completedItems.length - 1 && <Divider sx={{ mx: 2 }} />}
                  </React.Fragment>
                ))}
              </Box>
            </Collapse>
          </Box>
        </>
      )}

      {/* ── Floating add bar ── */}
      {activeList && (
        <Paper
          component="form"
          onSubmit={handleAddItem}
          elevation={0}
          sx={{
            position: 'fixed',
            bottom: { xs: 84, sm: 88, md: 28 },
            left: '50%',
            transform: 'translateX(-50%)',
            width: { xs: 'calc(100% - 32px)', sm: 580 },
            maxWidth: 580,
            borderRadius: 9999,
            display: 'grid',
            gridTemplateColumns: 'auto auto auto auto 1fr auto',
            alignItems: 'center',
            gap: 1,
            pl: 2,
            pr: 0.75,
            py: 0.65,
            zIndex: 1200,
            bgcolor: isDark ? alpha('#1E1F20', 0.94) : alpha('#FFFFFF', 0.94),
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: isDark ? '0 8px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(0,0,0,0.1)',
            transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
            '&:focus-within': {
              borderColor: 'primary.main',
              boxShadow: `0 8px 28px rgba(0,0,0,0.18), 0 0 0 3px ${alpha(theme.palette.primary.main, isDark ? 0.22 : 0.14)}`,
            },
            overflow: 'hidden',
          }}
        >
          {/* 1. Category dot toggle */}
          <Tooltip title={newCategory === 'daily' ? 'Täglicher Einkauf' : 'Allgemein'}>
            <Box
              onClick={() => setNewCategory(c => c === 'daily' ? 'general' : 'daily')}
              sx={{
                width: 12, height: 12, borderRadius: '50%', cursor: 'pointer',
                bgcolor: newCategory === 'daily' ? 'primary.main' : 'secondary.main',
                transition: 'background-color 0.2s',
              }}
            />
          </Tooltip>

          {/* 2. Quantity */}
          <InputBase
            value={newQuantity}
            onChange={(e) => setNewQuantity(e.target.value)}
            placeholder="1"
            sx={{ width: 28, input: { textAlign: 'center', fontSize: '0.9rem', fontWeight: 600 } }}
          />

          {/* 3. Unit */}
          <Select
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            variant="standard"
            disableUnderline
            sx={{ width: 44, fontSize: '0.85rem' }}
          >
            {UNITS.map(u => <MenuItem key={u} value={u} sx={{ fontSize: '0.85rem' }}>{u}</MenuItem>)}
          </Select>

          {/* 4. Divider */}
          <Box sx={{ width: 1, bgcolor: 'divider', height: 22 }} />

          {/* 5. Item name */}
          <InputBase
            placeholder="Artikel hinzufügen..."
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            autoComplete="off"
            fullWidth
            sx={{ minWidth: 0, input: { fontSize: '0.92rem' } }}
          />

          {/* 6. Submit */}
          <IconButton 
            type="submit" 
            disabled={!newItemText.trim()} 
            sx={{ 
              bgcolor: newItemText.trim() ? 'primary.main' : 'action.disabledBackground', 
              color: newItemText.trim() ? 'primary.contrastText' : 'action.disabled', 
              '&:hover': { bgcolor: 'primary.dark' }, 
              width: 38, 
              height: 38,
            }}
          >
            <AddIcon fontSize="small" />
          </IconButton>
        </Paper>
      )}

      {/* New List Dialog */}
      <Dialog open={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Neue Einkaufsliste</DialogTitle>
        <DialogContent>
          <TextField autoFocus fullWidth label="Name" value={newListName} onChange={(e) => setNewListName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleCreateList()} sx={{ mt: 1 }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsCreateModalOpen(false)}>Abbrechen</Button>
          <Button onClick={handleCreateList} variant="contained">Erstellen</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ShoppingList;
