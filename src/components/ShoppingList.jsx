import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTaskContext } from '../context/TaskContext';
import { db, commitFirestoreWrite } from '../firebase';
import { collection, doc, setDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, updateDoc, where, arrayUnion, arrayRemove, writeBatch } from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  Box, Typography, TextField, Button, IconButton, Select, MenuItem,
  CircularProgress, Divider, Checkbox, Dialog, DialogTitle, DialogContent,
  DialogActions, Chip, Avatar, Tooltip, Collapse, Paper, InputBase, LinearProgress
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
import CheckIcon from '@mui/icons-material/Check';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import StorefrontIcon from '@mui/icons-material/Storefront';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { startOfWeek, parseISO } from 'date-fns';
import { normalizeDesignStyle } from '../utils/shelfStyles';
import { syncNativeShopping } from '../utils/nativeBridge';
import { requestPush } from '../utils/pushApi';
import InviteByEmail from './InviteByEmail';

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

const UNIT_ALIAS_MAP = {
  kg: 'kg',
  g: 'g',
  l: 'L',
  ml: 'ml',
  pkg: 'Pkg.',
  'pkg.': 'Pkg.',
  x: 'x',
  '×': 'x',
};

const parseQuickShoppingInput = (rawText, currentQty = '1', currentUnit = 'x') => {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return { text: '', quantity: currentQty, unit: currentUnit };
  if (String(currentQty || '1').trim() !== '1' || currentUnit !== 'x') {
    return { text: trimmed, quantity: currentQty, unit: currentUnit };
  }
  const match = /^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|pkg\.?|x|×)\s+(.+)$/i.exec(trimmed);
  if (!match) {
    return { text: trimmed, quantity: currentQty, unit: currentUnit };
  }
  const qty = match[1].replace(',', '.');
  const unit = UNIT_ALIAS_MAP[match[2].toLowerCase()] || 'x';
  const name = match[3].trim();
  if (!name) return { text: trimmed, quantity: currentQty, unit: currentUnit };
  return { text: name, quantity: qty, unit };
};

function SortableItem({ item, toggleItem, deleteItem, adjustQuantity, designStyle = 'katalog', accent, isOverlay = false }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isKatalog = designStyle === 'katalog';
  const isBuchhandlung = designStyle === 'buchhandlung';

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item?.id || 'overlay', data: item });

  if (!item) return null;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.25 : 1,
  };

  const quantityLabel = item.quantity && item.quantity !== '1' && item.unit === 'x'
    ? `${item.quantity}×`
    : item.quantity && item.unit !== 'x'
    ? `${item.quantity} ${item.unit}`
    : '';

  const resolvedAccent = accent || theme.palette.primary.main;

  return (
    <Box
      ref={setNodeRef}
      style={style}
      sx={{
        display: 'flex',
        alignItems: 'center',
        px: isKatalog ? 1.5 : (isBuchhandlung ? 1.65 : 2),
        py: isKatalog ? 0.95 : (isBuchhandlung ? 1.1 : 1.1),
        gap: isKatalog ? 1 : 1.1,
        ...(isBuchhandlung && !isOverlay ? {
          mb: 1,
          borderRadius: '14px',
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          borderLeft: '3.5px solid',
          borderLeftColor: resolvedAccent,
        } : {}),
        transition: 'background-color 0.15s ease, border-color 0.15s ease',
        '&:hover': {
          bgcolor: isDark ? 'rgba(244,234,221,0.03)' : 'rgba(42,33,26,0.025)',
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
      {isKatalog ? (
        <Checkbox
          checked={item.completed}
          onChange={() => toggleItem && toggleItem(item.id, item.completed)}
          size="small"
          icon={
            <Box
              sx={{
                width: 18,
                height: 18,
                borderRadius: '5px',
                border: '1.5px solid',
                borderColor: resolvedAccent,
                transition: 'border-color 0.15s ease',
              }}
            />
          }
          checkedIcon={
            <Box
              sx={{
                width: 18,
                height: 18,
                borderRadius: '5px',
                border: '1.5px solid',
                borderColor: 'success.main',
                bgcolor: 'success.main',
                color: isDark ? '#171412' : '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckIcon sx={{ fontSize: 13 }} />
            </Box>
          }
          sx={{ p: 0.25 }}
        />
      ) : (
        <Checkbox
          checked={item.completed}
          onChange={() => toggleItem && toggleItem(item.id, item.completed)}
          size="small"
          icon={<RadioButtonUncheckedIcon sx={{ fontSize: 20, color: isBuchhandlung ? resolvedAccent : 'text.secondary', opacity: isBuchhandlung ? 0.85 : 0.7 }} />}
          checkedIcon={<CheckCircleIcon sx={{ fontSize: 20, color: 'success.main' }} />}
          sx={{ p: 0.25 }}
        />
      )}

      {/* Text & Crisp Quantity Tag */}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
          {quantityLabel && (
            <Box
              component="span"
              sx={{
                px: 0.7,
                py: 0.1,
                borderRadius: isKatalog ? '6px' : (isBuchhandlung ? '8px' : '9999px'),
                bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.11),
                color: 'primary.main',
                fontSize: '0.72rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {quantityLabel}
            </Box>
          )}
          <Typography
            variant="body2"
            sx={{
              fontSize: isKatalog ? '0.9rem' : '0.92rem',
              textDecoration: item.completed ? 'line-through' : 'none',
              color: item.completed ? 'text.secondary' : 'text.primary',
              fontWeight: item.completed ? 400 : 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.text}
          </Typography>
        </Box>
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
            borderRadius: isKatalog ? '8px' : (isBuchhandlung ? '10px' : 9999),
            bgcolor: 'background.surfaceVariant',
            border: isKatalog ? '1px solid' : 'none',
            borderColor: 'divider',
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
              borderRadius: isKatalog ? '6px' : '50%',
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
              borderRadius: isKatalog ? '6px' : '50%',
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

function CategorySection({ id, title, items, toggleItem, deleteItem, adjustQuantity, accent, designStyle = 'katalog' }) {
  const { setNodeRef } = useDroppable({ id });
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isKatalog = designStyle === 'katalog';
  const isBuchhandlung = designStyle === 'buchhandlung';

  if (isKatalog) {
    return (
      <Box
        sx={{
          bgcolor: 'background.paper',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        {/* Shaded Uppercase Header */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 1.75,
            py: 1,
            bgcolor: isDark ? 'rgba(244,234,221,0.035)' : 'rgba(42,33,26,0.035)',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: accent, flexShrink: 0 }} />
            <Typography
              variant="caption"
              sx={{
                color: 'text.primary',
                fontWeight: 700,
                fontSize: '0.72rem',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              {title}
            </Typography>
          </Box>
          <Box
            sx={{
              px: 0.9,
              py: 0.1,
              borderRadius: '6px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              fontSize: '0.7rem',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {items.length}
          </Box>
        </Box>

        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          <Box ref={setNodeRef} sx={{ minHeight: 52 }}>
            {items.map((item, index) => (
              <React.Fragment key={item.id}>
                <SortableItem
                  item={item}
                  toggleItem={toggleItem}
                  deleteItem={deleteItem}
                  adjustQuantity={adjustQuantity}
                  designStyle={designStyle}
                  accent={accent}
                />
                {index < items.length - 1 && <Divider />}
              </React.Fragment>
            ))}
            {items.length === 0 && (
              <Box sx={{ px: 2, py: 1.75 }}>
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem' }}>
                  Noch nichts hier
                </Typography>
              </Box>
            )}
          </Box>
        </SortableContext>
      </Box>
    );
  }

  return (
    <Box>
      {/* Section label */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 0.5, mb: 1.25 }}>
        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: accent, flexShrink: 0 }} />
        <Typography variant="subtitle1" sx={{ color: 'text.primary', fontFamily: (t) => t.typography.h5.fontFamily, fontWeight: 600, fontSize: '1.05rem', letterSpacing: '-0.01em' }}>
          {title}
        </Typography>
        <Box
          sx={{
            px: 1,
            py: 0.15,
            borderRadius: isBuchhandlung ? '10px' : 9999,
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
      {isBuchhandlung ? (
        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          <Box ref={setNodeRef} sx={{ minHeight: 52 }}>
            {items.map((item) => (
              <SortableItem
                key={item.id}
                item={item}
                toggleItem={toggleItem}
                deleteItem={deleteItem}
                adjustQuantity={adjustQuantity}
                designStyle={designStyle}
                accent={accent}
              />
            ))}
            {items.length === 0 && (
              <Box sx={{ px: 2.25, py: 2, borderRadius: '14px', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="body2" color="text.secondary">Noch nichts hier</Typography>
              </Box>
            )}
          </Box>
        </SortableContext>
      ) : (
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
                  <SortableItem
                    item={item}
                    toggleItem={toggleItem}
                    deleteItem={deleteItem}
                    adjustQuantity={adjustQuantity}
                    designStyle={designStyle}
                    accent={accent}
                  />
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
      )}
    </Box>
  );
}

function InStoreItemCard({ item, toggleItem, adjustQuantity, accent }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const resolvedAccent = accent || theme.palette.primary.main;
  const quantityLabel = item.quantity && item.quantity !== '1' && item.unit === 'x'
    ? `${item.quantity}×`
    : item.quantity && item.unit !== 'x'
    ? `${item.quantity} ${item.unit}`
    : '';

  return (
    <Box
      onClick={() => toggleItem && toggleItem(item.id, item.completed)}
      sx={{
        minHeight: 60,
        px: 1.75,
        py: 1.15,
        borderRadius: '16px',
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: '4px solid',
        borderLeftColor: resolvedAccent,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        cursor: 'pointer',
        userSelect: 'none',
        transition: 'transform 0.12s ease, background-color 0.15s ease, border-color 0.15s ease',
        '&:active': {
          transform: 'scale(0.985)',
          bgcolor: alpha(theme.palette.success.main, isDark ? 0.14 : 0.08),
        },
      }}
    >
      <Box
        sx={{
          width: 28,
          height: 28,
          borderRadius: '50%',
          border: '2px solid',
          borderColor: resolvedAccent,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      />

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.9, flexWrap: 'wrap' }}>
        {quantityLabel && (
          <Box
            component="span"
            sx={{
              px: 0.9,
              py: 0.2,
              borderRadius: '8px',
              bgcolor: alpha(resolvedAccent, isDark ? 0.22 : 0.12),
              color: resolvedAccent,
              fontSize: '0.8rem',
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              flexShrink: 0,
            }}
          >
            {quantityLabel}
          </Box>
        )}
        <Typography
          variant="body1"
          sx={{
            fontSize: '1rem',
            fontWeight: 600,
            color: 'text.primary',
            lineHeight: 1.25,
            wordBreak: 'break-word',
          }}
        >
          {item.text}
        </Typography>
      </Box>

      {adjustQuantity && (
        <Box
          onClick={(e) => e.stopPropagation()}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            borderRadius: '10px',
            bgcolor: 'background.surfaceVariant',
            border: '1px solid',
            borderColor: 'divider',
            p: 0.25,
            flexShrink: 0,
          }}
        >
          <Box
            component="button"
            type="button"
            aria-label="Menge verringern"
            onClick={() => adjustQuantity(item, -1)}
            sx={{
              border: 'none',
              bgcolor: 'transparent',
              color: 'text.secondary',
              width: 30,
              height: 30,
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '1.05rem',
              fontWeight: 700,
            }}
          >
            −
          </Box>
          <Box
            component="button"
            type="button"
            aria-label="Menge erhöhen"
            onClick={() => adjustQuantity(item, 1)}
            sx={{
              border: 'none',
              bgcolor: 'transparent',
              color: 'primary.main',
              width: 30,
              height: 30,
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '1.05rem',
              fontWeight: 700,
            }}
          >
            +
          </Box>
        </Box>
      )}
    </Box>
  );
}

const ShoppingList = () => {
  const { user } = useAuth();
  const { knownUsers = [], showSnackbar, userDisplayName, designStyle } = useTaskContext();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const currentDesign = normalizeDesignStyle(designStyle);
  const isKatalog = currentDesign === 'katalog';
  const isBuchhandlung = currentDesign === 'buchhandlung';

  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [inStoreMode, setInStoreMode] = useState(false);
  const [inStoreAddExpanded, setInStoreAddExpanded] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  useEffect(() => {
    if (!inStoreMode) {
      setWakeLockActive(false);
      return undefined;
    }
    let cancelled = false;
    let sentinel = null;
    const requestWakeLock = async () => {
      if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
        return;
      }
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };
    const handleVisibility = () => {
      if (!cancelled && document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel) {
        sentinel.release().catch(() => {});
      }
      setWakeLockActive(false);
    };
  }, [inStoreMode]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const syncOnline = () => {
      if (typeof navigator !== 'undefined') setIsOnline(navigator.onLine);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', syncOnline);
    document.addEventListener('visibilitychange', syncOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', syncOnline);
      document.removeEventListener('visibilitychange', syncOnline);
    };
  }, []);

  const [allLists, setAllLists] = useState([]);
  const [activeListId, setActiveListId] = useState('');
  const activeList = allLists.find(l => l.id === activeListId);

  const [items, setItems] = useState([]);
  const [newItemText, setNewItemText] = useState('');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newUnit, setNewUnit] = useState('x');
  const [newCategory, setNewCategory] = useState('daily');

  const [selectedUserToInvite, setSelectedUserToInvite] = useState('');
  const [isListLoading, setIsListLoading] = useState(Boolean(user));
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
    if (!user) return undefined;
    const fallbackMs = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 1000 : 3500;
    const loadingTimer = setTimeout(() => setIsListLoading(false), fallbackMs);
    const q = query(collection(db, 'shared_lists'), where('members', 'array-contains', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      clearTimeout(loadingTimer);
      const lists = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllLists(lists);
      setActiveListId((prev) => {
        if (lists.length === 0) return '';
        if (prev && lists.some(l => l.id === prev)) return prev;
        return lists[0].id;
      });
      setIsListLoading(false);
    }, (err) => {
      clearTimeout(loadingTimer);
      console.warn('ShoppingList lists snapshot warning:', err);
      setIsListLoading(false);
    });
    return () => {
      clearTimeout(loadingTimer);
      unsub();
    };
  }, [user]);

  useEffect(() => {
    if (!user || !activeListId) return undefined;
    const q = query(collection(db, 'shared_lists', activeListId, 'items'), orderBy('createdAt', 'desc'));
    let unsub = () => {};
    let retryTimer = null;
    let retries = 0;
    const subscribe = () => onSnapshot(q, (snap) => {
      retries = 0;
      const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
      const loaded = [];
      snap.docs.forEach(d => {
        const item = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) };
        if (item.completed && item.completedAt && parseISO(item.completedAt) < weekStart) {
          commitFirestoreWrite(deleteDoc(doc(db, 'shared_lists', activeListId, 'items', item.id)));
        } else {
          loaded.push(item);
        }
      });
      setItems(loaded);
      setIsListLoading(false);
    }, (err) => {
      setIsListLoading(false);
      // A list that was just created or joined exists locally before the server knows the
      // membership, so the first read can be refused.
      if (err?.code === 'permission-denied' && retries < 6) {
        retryTimer = setTimeout(() => { unsub = subscribe(); }, 500 * 2 ** retries);
        retries += 1;
        return;
      }
      console.warn('ShoppingList items snapshot warning:', err);
    });
    unsub = subscribe();
    return () => {
      clearTimeout(retryTimer);
      unsub();
    };
  }, [user, activeListId]);

  const invitableUsers = knownUsers.filter(u => u.uid !== user?.uid && !activeList?.members?.includes(u.uid));
  const effectiveInviteUid = selectedUserToInvite && invitableUsers.some(u => u.uid === selectedUserToInvite)
    ? selectedUserToInvite
    : (invitableUsers[0]?.uid || '');

  const handleCreateList = () => {
    if (!user || !newListName.trim()) return;
    const id = uuidv4();
    commitFirestoreWrite(
      setDoc(doc(db, 'shared_lists', id), {
        name: newListName.trim(),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        members: [user.uid],
      })
    );
    setActiveListId(id);
    setIsCreateModalOpen(false);
    setNewListName('');
  };

  const inviteUser = (uid) => {
    if (!uid || !activeList || activeList.members?.includes(uid)) return;
    commitFirestoreWrite(
      updateDoc(doc(db, 'shared_lists', activeList.id), { pendingMembers: arrayUnion(uid) })
    );
    setSelectedUserToInvite('');
    showSnackbar('Einladung gesendet!');
  };

  const handleLeaveList = () => {
    if (!user || !activeList) return;
    if (confirm('Liste wirklich verlassen?')) {
      commitFirestoreWrite(
        updateDoc(doc(db, 'shared_lists', activeList.id), { members: arrayRemove(user.uid) })
      );
    }
  };

  const addItemToList = (text, quantity = '1', unit = 'x', category = 'daily') => {
    const cleanText = (text || '').trim();
    if (!cleanText || !user || !activeList) return;
    const myName = userDisplayName || user.displayName || user.email;
    const catItems = items.filter(i => (i.category || 'daily') === category);
    const maxOrder = catItems.reduce((m, i) => Math.max(m, i.order || 0), 0);
    const id = uuidv4();
    commitFirestoreWrite(
      setDoc(doc(db, 'shared_lists', activeList.id, 'items', id), {
        text: cleanText,
        quantity: (quantity || '1').toString().trim() || '1',
        unit: unit || 'x',
        completed: false,
        createdAt: serverTimestamp(),
        addedBy: myName,
        category,
        order: maxOrder + 10
      })
    );

    // Track frequency for "Häufig gekauft" quick-add chips
    try {
      const key = cleanText.toLowerCase().replace(/[.#$/[\]]/g, '_');
      const existingFreq = activeList.frequentItems || {};
      const prev = existingFreq[key];
      commitFirestoreWrite(
        setDoc(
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
        )
      );
    } catch {
      // ignore frequency tracking errors
    }
  };

  const handleAddItem = (e) => {
    e.preventDefault();
    if (!newItemText.trim() || !user || !activeList) return;
    const parsed = parseQuickShoppingInput(newItemText, newQuantity, newUnit);
    addItemToList(parsed.text, parsed.quantity, parsed.unit, newCategory);
    setNewItemText('');
    setNewQuantity('1');
    setNewUnit('x');
    if (inStoreMode) setInStoreAddExpanded(false);
  };

  const toggleItem = (id, currentStatus) => {
    if (!user || !activeList) return;
    const myName = userDisplayName || user.displayName || user.email || 'Unbekannt';
    const updateData = { completed: !currentStatus };
    if (!currentStatus) {
      updateData.completedAt = new Date().toISOString();
      updateData.completedBy = myName;
      const remaining = items.filter(i => !i.completed && i.id !== id);
      if (remaining.length === 0 && items.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        requestPush(user, '/api/shopping', { listId: activeList.id });
      }
    } else {
      updateData.completedAt = null;
      updateData.completedBy = null;
    }
    commitFirestoreWrite(updateDoc(doc(db, 'shared_lists', activeList.id, 'items', id), updateData));
  };

  const deleteItem = (id) => {
    if (!user || !activeList) return;
    commitFirestoreWrite(deleteDoc(doc(db, 'shared_lists', activeList.id, 'items', id)));
  };

  const adjustQuantity = (item, direction) => {
    if (!user || !activeList || !item) return;
    const unit = item.unit || 'x';
    const current = parseFloat(String(item.quantity || '1').replace(',', '.')) || 1;
    const step = (unit === 'g' || unit === 'ml') ? 100 : (unit === 'kg' || unit === 'L') ? 0.5 : 1;
    const minVal = (unit === 'g' || unit === 'ml') ? 50 : (unit === 'kg' || unit === 'L') ? 0.5 : 1;
    const nextRaw = Math.max(minVal, Math.round((current + direction * step) * 100) / 100);
    if (nextRaw === current) return;
    commitFirestoreWrite(
      updateDoc(doc(db, 'shared_lists', activeList.id, 'items', item.id), {
        quantity: String(nextRaw),
      })
    );
  };

  const handleClearCompleted = () => {
    if (!user || !activeList || completedItems.length === 0) return;
    const batch = writeBatch(db);
    completedItems.forEach((item) => {
      batch.delete(doc(db, 'shared_lists', activeList.id, 'items', item.id));
    });
    commitFirestoreWrite(batch.commit());
    setClearCompletedOpen(false);
    setShowCompleted(false);
  };

  const dailyItems = items.filter(i => (i.category || 'daily') === 'daily' && !i.completed).sort((a, b) => (a.order || 0) - (b.order || 0));
  const generalItems = items.filter(i => i.category === 'general' && !i.completed).sort((a, b) => (a.order || 0) - (b.order || 0));
  const completedItems = items.filter(i => i.completed);

  const handleDragEnd = ({ active, over }) => {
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
      if (overIndex !== -1) list.splice(overIndex, 0, activeItem);
      else list.push(activeItem);
    } else {
      if (active.id === over.id) return;
      const overIndex = list.findIndex(i => i.id === over.id);
      if (activeIndex !== -1 && overIndex !== -1) list = arrayMove(list, activeIndex, overIndex);
    }
    const batch = writeBatch(db);
    list.forEach((item, index) => {
      batch.update(doc(db, 'shared_lists', activeList.id, 'items', item.id), { order: index * 10, category: targetCategory });
    });
    commitFirestoreWrite(batch.commit());
  };

  useEffect(() => {
    if (!user || !activeList) {
      syncNativeShopping('Einkaufsliste', '', []);
      return;
    }
    const openOrdered = [...dailyItems, ...generalItems].map((item) => {
      const cat = item.category === 'general' ? 'general' : 'daily';
      const qtyLabel =
        item.quantity && item.quantity !== '1' && item.unit === 'x'
          ? `${item.quantity}×`
          : item.quantity && item.unit !== 'x'
          ? `${item.quantity} ${item.unit}`
          : '';
      return {
        id: item.id,
        text: item.text || '',
        qtyLabel,
        category: cat,
        color: cat === 'general' ? '#7FA98B' : '#D9825B',
      };
    });
    syncNativeShopping(activeList.name || 'Einkaufsliste', activeList.id, openOrdered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeList?.id, activeList?.name, items]);

  if (!user) {
    if (isKatalog) {
      return (
        <Box sx={{ maxWidth: 460, mx: 'auto', mt: { xs: 3, sm: 6 }, px: { xs: 0.5, sm: 0 } }}>
          <Box
            sx={{
              bgcolor: 'background.paper',
              borderRadius: '14px',
              border: '1px solid',
              borderColor: 'divider',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                px: 2,
                py: 1,
                bgcolor: isDark ? 'rgba(244,234,221,0.035)' : 'rgba(42,33,26,0.035)',
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'text.primary',
                  }}
                >
                  Einkaufsliste · Katalog
                </Typography>
              </Box>
              <Box
                sx={{
                  px: 0.9,
                  py: 0.15,
                  borderRadius: '6px',
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  color: 'text.secondary',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                }}
              >
                Synchron
              </Box>
            </Box>
            <Box sx={{ px: 3, py: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1.5 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: '12px',
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                  border: '1px solid',
                  borderColor: alpha(theme.palette.primary.main, 0.28),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShoppingCartIcon sx={{ fontSize: 24 }} />
              </Box>
              <Typography
                variant="h6"
                sx={{
                  fontFamily: (t) => t.typography.h5.fontFamily,
                  fontWeight: 700,
                  fontSize: '1.12rem',
                  color: 'text.primary',
                }}
              >
                Einloggen um die Einkaufsliste zu nutzen.
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem', maxWidth: 320 }}>
                Gemeinsame Listen, „Im Laden“-Modus (große Einhand-Zeilen &amp; Display bleibt an), Smart-Eingabe wie „2kg Äpfel“ und Widget-Sync stehen nach der Anmeldung bereit.
              </Typography>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', justifyContent: 'center', pt: 0.5 }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1.05, py: 0.3, borderRadius: '8px', bgcolor: alpha(theme.palette.success.main, isDark ? 0.16 : 0.1), color: 'success.main', fontSize: '0.7rem', fontWeight: 700 }}>
                  <StorefrontIcon sx={{ fontSize: 13 }} />
                  Im Laden-Modus
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1.05, py: 0.3, borderRadius: '8px', bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1), color: 'primary.main', fontSize: '0.7rem', fontWeight: 700 }}>
                  2kg Äpfel → Smart
                </Box>
              </Box>
            </Box>
          </Box>
        </Box>
      );
    }

    if (isBuchhandlung) {
      return (
        <Box sx={{ maxWidth: 460, mx: 'auto', mt: { xs: 3, sm: 6 }, px: { xs: 0.5, sm: 0 } }}>
          <Box
            sx={{
              bgcolor: 'background.paper',
              borderRadius: '16px',
              border: '1px solid',
              borderColor: 'divider',
              borderLeft: '4px solid',
              borderLeftColor: 'primary.main',
              p: { xs: 2.5, sm: 3.25 },
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '12px',
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShoppingCartIcon sx={{ fontSize: 21 }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', fontSize: '0.68rem' }}>
                  Buchhandlung · Auslage
                </Typography>
                <Typography variant="h6" sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontWeight: 700, fontSize: '1.08rem', lineHeight: 1.25 }}>
                  Einloggen um die Einkaufsliste zu nutzen.
                </Typography>
              </Box>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem' }}>
              Melde dich an, um tägliche Einkäufe und gemeinsame Listen auf allen Geräten im Blick zu behalten.
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', pt: 0.25 }}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.4, borderRadius: '10px', bgcolor: alpha(theme.palette.primary.main, 0.1), color: 'primary.main', fontSize: '0.74rem', fontWeight: 600 }}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'primary.main' }} />
                Täglicher Einkauf
              </Box>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.4, borderRadius: '10px', bgcolor: alpha(theme.palette.secondary.main, 0.12), color: 'secondary.main', fontSize: '0.74rem', fontWeight: 600 }}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'secondary.main' }} />
                Allgemein
              </Box>
            </Box>
          </Box>
        </Box>
      );
    }

    return (
      <Box sx={{ maxWidth: 440, mx: 'auto', mt: 6, px: 3, py: 5, borderRadius: '20px', bgcolor: 'background.surfaceVariant', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 2, color: 'text.secondary' }}>
        <ShoppingCartIcon sx={{ fontSize: 46 }} />
        <Typography fontWeight={600}>Einloggen um die Einkaufsliste zu nutzen.</Typography>
      </Box>
    );
  }

  if (isListLoading) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>;

  const totalOpenCount = dailyItems.length + generalItems.length;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0, pb: 14, maxWidth: 680, mx: 'auto' }}>
      {!isOnline && (
        <Box
          sx={{
            mb: 2,
            px: 2.25,
            py: 1.25,
            bgcolor: alpha(theme.palette.warning.main, isDark ? 0.14 : 0.1),
            color: 'warning.main',
            border: '1px solid',
            borderColor: alpha(theme.palette.warning.main, 0.35),
            borderRadius: isKatalog || isBuchhandlung ? '14px' : '16px',
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <CloudOffIcon fontSize="small" />
          <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.84rem' }}>
            Offline-Modus aktiv — Einkaufslisten-Änderungen werden lokal gespeichert und automatisch synchronisiert.
          </Typography>
        </Box>
      )}

      {/* ── Top bar: list selector ── */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 2.5,
          px: isKatalog ? 1.75 : 2,
          py: isKatalog ? 0.9 : 1,
          borderRadius: isKatalog ? '14px' : (isBuchhandlung ? '16px' : '20px'),
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          ...(isBuchhandlung ? {
            borderLeft: '4px solid',
            borderLeftColor: 'primary.main',
          } : {}),
        }}
      >
        <Select
          value={activeListId}
          onChange={(e) => setActiveListId(e.target.value)}
          size="small"
          displayEmpty
          variant="standard"
          disableUnderline
          sx={{
            fontFamily: isKatalog || isBuchhandlung ? (t) => t.typography.h5.fontFamily : 'inherit',
            fontWeight: 700,
            fontSize: isKatalog || isBuchhandlung ? '1.12rem' : '1.05rem',
            flex: 1,
            minWidth: 0,
            '.MuiSelect-select': { py: 0.25 },
          }}
        >
          {allLists.length === 0 && <MenuItem value="" disabled>Keine Listen</MenuItem>}
          {allLists.map(l => <MenuItem key={l.id} value={l.id}>{l.name || 'Einkaufsliste'}</MenuItem>)}
        </Select>

        {activeList && (isKatalog || isBuchhandlung) && (
          <Box
            sx={{
              px: 1,
              py: 0.25,
              borderRadius: isKatalog ? '6px' : '10px',
              bgcolor: isDark ? 'rgba(244,234,221,0.06)' : 'rgba(42,33,26,0.05)',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              fontSize: '0.72rem',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              flexShrink: 0,
            }}
          >
            {totalOpenCount} offen
          </Box>
        )}

        <Tooltip title="Neue Liste erstellen">
          <IconButton
            size="small"
            onClick={() => setIsCreateModalOpen(true)}
            sx={{
              borderRadius: isKatalog || isBuchhandlung ? '10px' : '50%',
              bgcolor: 'background.surfaceVariant',
              '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.14), color: 'primary.main' },
            }}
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
                borderRadius: isKatalog || isBuchhandlung ? '10px' : '50%',
                bgcolor: showMeta ? alpha(theme.palette.primary.main, 0.14) : 'background.surfaceVariant',
                color: showMeta ? 'primary.main' : 'text.secondary',
              }}
            >
              {showMeta ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* ── Dedicated Mode Switch: Liste planen vs. Im Laden ── */}
      {activeList && (
        <Box
          role="tablist"
          aria-label="Einkaufslisten-Modus"
          sx={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 0.5,
            p: 0.45,
            mb: 1.5,
            borderRadius: isKatalog ? '12px' : '14px',
            bgcolor: 'background.surfaceVariant',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box
            component="button"
            type="button"
            role="tab"
            aria-selected={!inStoreMode}
            onClick={() => {
              setInStoreMode(false);
              setInStoreAddExpanded(false);
            }}
            sx={{
              border: '1px solid',
              borderColor: !inStoreMode ? 'divider' : 'transparent',
              bgcolor: !inStoreMode ? 'background.paper' : 'transparent',
              color: !inStoreMode ? 'text.primary' : 'text.secondary',
              boxShadow: !inStoreMode ? (isDark ? '0 1px 4px rgba(0,0,0,0.35)' : '0 1px 3px rgba(0,0,0,0.08)') : 'none',
              borderRadius: isKatalog ? '9px' : '10px',
              py: 0.85,
              px: 1.25,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.75,
              fontFamily: 'inherit',
              fontSize: '0.82rem',
              fontWeight: !inStoreMode ? 700 : 600,
              cursor: 'pointer',
              transition: 'all 0.16s ease',
            }}
          >
            <FormatListBulletedIcon sx={{ fontSize: 17 }} />
            <span>Liste planen</span>
          </Box>
          <Box
            component="button"
            type="button"
            role="tab"
            aria-selected={inStoreMode}
            onClick={() => setInStoreMode(true)}
            sx={{
              border: '1px solid',
              borderColor: inStoreMode ? theme.palette.success.main : 'transparent',
              bgcolor: inStoreMode ? theme.palette.success.main : 'transparent',
              color: inStoreMode ? (isDark ? '#171412' : '#FFFFFF') : 'text.secondary',
              boxShadow: inStoreMode ? (isDark ? '0 2px 8px rgba(127,169,139,0.28)' : '0 2px 6px rgba(95,138,108,0.22)') : 'none',
              borderRadius: isKatalog ? '9px' : '10px',
              py: 0.85,
              px: 1.25,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.75,
              fontFamily: 'inherit',
              fontSize: '0.82rem',
              fontWeight: inStoreMode ? 700 : 600,
              cursor: 'pointer',
              transition: 'all 0.16s ease',
            }}
          >
            <StorefrontIcon sx={{ fontSize: 17 }} />
            <span>Im Laden</span>
            {inStoreMode && wakeLockActive && (
              <Box
                component="span"
                title="Display bleibt an"
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: isDark ? '#171412' : '#FFFFFF',
                  opacity: 0.85,
                  ml: -0.15,
                }}
              />
            )}
          </Box>
        </Box>
      )}

      {/* ── Collapsible meta panel ── */}
      <Collapse in={showMeta && !!activeList}>
        <Box
          sx={{
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            ...(isBuchhandlung ? { borderLeft: '4px solid', borderLeftColor: 'secondary.main' } : {}),
            borderRadius: isKatalog || isBuchhandlung ? '14px' : '16px',
            p: 2.25,
            mb: 2.5,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          {/* Members */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {activeList?.members?.map(uid => {
              const u = knownUsers.find(x => x.uid === uid);
              const label = uid === user.uid ? 'Du' : (u?.displayName || '?');
              return (
                <Chip
                  key={uid}
                  avatar={<Avatar sx={{ bgcolor: uid === user.uid ? 'primary.main' : 'grey.500', fontSize: '0.7rem', width: 22, height: 22 }}>{label[0]}</Avatar>}
                  label={label}
                  size="small"
                  variant={uid === user.uid ? 'filled' : 'outlined'}
                  color={uid === user.uid ? 'primary' : 'default'}
                  sx={isKatalog || isBuchhandlung ? { borderRadius: '8px' } : undefined}
                />
              );
            })}
          </Box>

          {/* Invite row */}
          {invitableUsers.length > 0 && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <PersonAddIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
              <Select value={effectiveInviteUid} onChange={(e) => setSelectedUserToInvite(e.target.value)} size="small" sx={{ flex: 1, fontSize: '0.85rem' }}>
                {invitableUsers.map(u => <MenuItem key={u.uid} value={u.uid}>{u.displayName}</MenuItem>)}
              </Select>
              <Button variant="contained" size="small" onClick={() => inviteUser(effectiveInviteUid)} sx={{ whiteSpace: 'nowrap', borderRadius: isKatalog || isBuchhandlung ? '10px' : undefined }}>
                Einladen
              </Button>
            </Box>
          )}
          <InviteByEmail onFound={inviteUser} />

          <Button variant="text" color="error" size="small" onClick={handleLeaveList} sx={{ alignSelf: 'flex-start', fontSize: '0.78rem', px: 1 }}>
            Liste verlassen
          </Button>
        </Box>
      </Collapse>

      {!activeList ? (
        <Box
          sx={{
            textAlign: 'center',
            mt: 5,
            p: 4,
            borderRadius: isKatalog || isBuchhandlung ? '14px' : '20px',
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            color: 'text.secondary',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1.5,
          }}
        >
          <ShoppingCartIcon sx={{ fontSize: 44, opacity: 0.55 }} />
          <Typography fontWeight={600}>Keine aktive Liste. Erstelle eine neue!</Typography>
        </Box>
      ) : (
        <>
          {/* Wagen-Fortschrittskarte („Im Wagen“) */}
          {(totalOpenCount > 0 || completedItems.length > 0) && (() => {
            const totalAll = totalOpenCount + completedItems.length;
            const cartPct = totalAll === 0 ? 0 : Math.round((completedItems.length / totalAll) * 100);
            const allInCart = totalOpenCount === 0 && completedItems.length > 0;
            return (
              <Box
                sx={{
                  mb: 2.25,
                  p: inStoreMode ? 1.85 : 1.35,
                  borderRadius: isKatalog ? '14px' : '16px',
                  bgcolor: allInCart
                    ? alpha(theme.palette.success.main, isDark ? 0.16 : 0.1)
                    : 'background.paper',
                  border: '1px solid',
                  borderColor: allInCart ? alpha(theme.palette.success.main, 0.4) : 'divider',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{
                        fontFamily: (t) => t.typography.h5.fontFamily,
                        fontWeight: 700,
                        fontSize: inStoreMode ? '1.05rem' : '0.92rem',
                        color: allInCart ? 'success.main' : 'text.primary',
                      }}
                    >
                      {allInCart ? 'Alles im Wagen ✓' : `${completedItems.length} / ${totalAll} im Wagen`}
                    </Typography>
                    {inStoreMode && wakeLockActive && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.4,
                          px: 0.85,
                          py: 0.18,
                          borderRadius: '8px',
                          bgcolor: alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12),
                          color: 'warning.main',
                          fontSize: '0.67rem',
                          fontWeight: 700,
                        }}
                      >
                        <LightModeOutlinedIcon sx={{ fontSize: 12 }} />
                        Display bleibt an
                      </Box>
                    )}
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      color: allInCart ? 'success.main' : 'primary.main',
                      fontSize: '0.78rem',
                    }}
                  >
                    {cartPct}%
                  </Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={cartPct}
                  color={allInCart ? 'success' : 'primary'}
                  sx={{ height: inStoreMode ? 7 : 5, borderRadius: 9999 }}
                />
              </Box>
            );
          })()}

          {/* Schnell-Chips: Häufig gekauft (Plan-Modus) */}
          {!inStoreMode && (() => {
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
                  sx={{
                    display: 'block',
                    mb: 1,
                    px: 0.5,
                    textTransform: 'uppercase',
                    letterSpacing: isKatalog ? '0.08em' : '0.04em',
                    fontSize: '0.68rem',
                  }}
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
                        px: isKatalog ? 1.2 : 1.4,
                        py: isKatalog ? 0.45 : 0.55,
                        borderRadius: isKatalog ? '8px' : (isBuchhandlung ? '10px' : 9999),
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

          {inStoreMode ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
              {totalOpenCount === 0 && (
                <Box
                  sx={{
                    p: 3.5,
                    borderRadius: '18px',
                    bgcolor: alpha(theme.palette.success.main, isDark ? 0.12 : 0.08),
                    border: '1px solid',
                    borderColor: alpha(theme.palette.success.main, 0.35),
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <CheckCircleIcon sx={{ fontSize: 38, color: 'success.main' }} />
                  <Typography variant="h6" sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontWeight: 700 }}>
                    Einkauf komplett!
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Alle Artikel liegen im Wagen. Unten kannst du jederzeit noch etwas spontan ergänzen.
                  </Typography>
                </Box>
              )}

              {dailyItems.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 0.5,
                      color: 'primary.main',
                      fontWeight: 800,
                      fontSize: '0.7rem',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Täglicher Einkauf · {dailyItems.length}
                  </Typography>
                  {dailyItems.map((item) => (
                    <InStoreItemCard
                      key={item.id}
                      item={item}
                      toggleItem={toggleItem}
                      adjustQuantity={adjustQuantity}
                      accent={theme.palette.primary.main}
                    />
                  ))}
                </Box>
              )}

              {generalItems.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 0.5,
                      color: 'secondary.main',
                      fontWeight: 800,
                      fontSize: '0.7rem',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Allgemein · {generalItems.length}
                  </Typography>
                  {generalItems.map((item) => (
                    <InStoreItemCard
                      key={item.id}
                      item={item}
                      toggleItem={toggleItem}
                      adjustQuantity={adjustQuantity}
                      accent={theme.palette.secondary.main}
                    />
                  ))}
                </Box>
              )}
            </Box>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={(e) => setActiveDragId(e.active.id)}
              onDragEnd={handleDragEnd}
            >
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: isKatalog ? 2.25 : 3 }}>
                <CategorySection
                  id="daily-container"
                  title="Täglicher Einkauf"
                  items={dailyItems}
                  toggleItem={toggleItem}
                  deleteItem={deleteItem}
                  adjustQuantity={adjustQuantity}
                  accent={theme.palette.primary.main}
                  designStyle={currentDesign}
                />
                <CategorySection
                  id="general-container"
                  title="Allgemein"
                  items={generalItems}
                  toggleItem={toggleItem}
                  deleteItem={deleteItem}
                  adjustQuantity={adjustQuantity}
                  accent={theme.palette.secondary.main}
                  designStyle={currentDesign}
                />
              </Box>

              <DragOverlay>
                {activeDragId && (
                  <Box
                    sx={{
                      bgcolor: 'background.paper',
                      boxShadow: 6,
                      borderRadius: isKatalog || isBuchhandlung ? '14px' : '16px',
                      border: '1px solid',
                      borderColor: 'primary.main',
                      px: 1.5,
                      py: 0.75,
                    }}
                  >
                    <SortableItem item={items.find(i => i.id === activeDragId)} designStyle={currentDesign} isOverlay />
                  </Box>
                )}
              </DragOverlay>
            </DndContext>
          )}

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
                  borderRadius: isKatalog ? '8px' : (isBuchhandlung ? '10px' : 9999),
                  bgcolor: isKatalog ? 'background.paper' : 'background.surfaceVariant',
                  border: isKatalog ? '1px solid' : 'none',
                  borderColor: 'divider',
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
                  sx={{ borderRadius: isKatalog ? '8px' : (isBuchhandlung ? '10px' : 9999), fontSize: '0.76rem', px: 1.25, py: 0.45 }}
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
              <Box
                sx={{
                  mt: 1.5,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  ...(isBuchhandlung ? { borderLeft: '4px solid', borderLeftColor: 'success.main' } : {}),
                  borderRadius: isKatalog ? '14px' : (isBuchhandlung ? '16px' : '20px'),
                  overflow: 'hidden',
                  opacity: 0.78,
                }}
              >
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
                    {i < completedItems.length - 1 && <Divider sx={{ mx: isKatalog ? 0 : 2 }} />}
                  </React.Fragment>
                ))}
              </Box>
            </Collapse>
          </Box>
        </>
      )}

      {/* ── Floating add bar (collapses to pill in In-Store mode) ── */}
      {activeList && inStoreMode && !inStoreAddExpanded && (
        <Box
          onClick={() => setInStoreAddExpanded(true)}
          sx={{
            position: 'fixed',
            bottom: { xs: 86, sm: 90, md: 28 },
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            px: 2.25,
            py: 1.1,
            borderRadius: 9999,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.75,
            fontWeight: 700,
            fontSize: '0.88rem',
            cursor: 'pointer',
            userSelect: 'none',
            boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.55)' : '0 8px 20px rgba(38,31,26,0.22)',
            transition: 'transform 0.14s ease',
            '&:active': { transform: 'translateX(-50%) scale(0.96)' },
          }}
        >
          <AddIcon sx={{ fontSize: 19 }} />
          <span>Spontan hinzufügen</span>
        </Box>
      )}

      {activeList && (!inStoreMode || inStoreAddExpanded) && (
        <Paper
          component="form"
          onSubmit={handleAddItem}
          elevation={0}
          sx={{
            position: 'fixed',
            bottom: { xs: 84, sm: 88, md: 28 },
            left: '50%',
            transform: 'translateX(-50%)',
            width: { xs: 'calc(100% - 28px)', sm: 580 },
            maxWidth: 580,
            borderRadius: isKatalog ? '14px' : (isBuchhandlung ? '16px' : 9999),
            display: 'grid',
            gridTemplateColumns: inStoreMode ? 'auto auto auto auto 1fr auto auto' : 'auto auto auto auto 1fr auto',
            alignItems: 'center',
            gap: 0.85,
            pl: isKatalog ? 1.75 : 2,
            pr: 0.75,
            py: 0.65,
            zIndex: 1200,
            bgcolor: isDark ? alpha('#211D1A', 0.96) : alpha('#FFFDF9', 0.96),
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid',
            borderColor: 'divider',
            ...(isBuchhandlung ? {
              borderLeft: '4px solid',
              borderLeftColor: newCategory === 'daily' ? 'primary.main' : 'secondary.main',
            } : {}),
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
            placeholder="Artikel oder z.B. 2kg Äpfel..."
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            autoFocus={inStoreMode && inStoreAddExpanded}
            autoComplete="off"
            fullWidth
            sx={{ minWidth: 0, input: { fontSize: '0.92rem' } }}
          />

          {/* Optional close in In-Store mode */}
          {inStoreMode && (
            <IconButton
              size="small"
              onClick={() => setInStoreAddExpanded(false)}
              sx={{ color: 'text.secondary', width: 30, height: 30 }}
            >
              <CloseIcon sx={{ fontSize: 17 }} />
            </IconButton>
          )}

          {/* 6. Submit */}
          <IconButton
            type="submit"
            disabled={!newItemText.trim()}
            sx={{
              borderRadius: isKatalog ? '10px' : (isBuchhandlung ? '12px' : '50%'),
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
