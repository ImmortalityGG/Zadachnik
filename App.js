import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity, Image, Dimensions,
  FlatList, Modal, SafeAreaView, PanResponder, StatusBar, ScrollView, Animated
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Line, Circle, Polygon, Text as SvgText } from 'react-native-svg';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

const TASKS_KEY = '@zadachnik_tasks_v1';
const CATS_KEY = '@zadachnik_cats_v1';
const ONBOARDING_KEY = '@zadachnik_onboarded_v1';

const PRIORITIES = [
  { id: 'normal', label: 'Обычная', color: '#38BDF8', level: 1 },
  { id: 'medium', label: 'Важная', color: '#F59E0B', level: 2 },
  { id: 'urgent', label: 'Срочная', color: '#EF4444', level: 3 },
];

const DEFAULT_CATEGORIES = [
  { name: 'Учеба', color: '#38BDF8' },
  { name: 'Личное', color: '#A855F7' },
];

const CAT_COLORS = ['#38BDF8', '#A855F7', '#14B8A6', '#F97316', '#EC4899', '#EAB308'];
const HOURS = Array.from({ length: 24 }, (_, i) => `${i < 10 ? '0' : ''}${i}:00`);
const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

const BG_STARS = Array.from({ length: 120 }, (_, i) => ({
  id: i,
  cx: (i * 197) % 1000,
  cy: (i * 313) % 1000,
  r: (i % 3) * 0.7 + 0.8,
  opacity: (i % 5) * 0.15 + 0.25,
}));

const formatDate = (dateObj) => {
  const d = dateObj.getDate();
  const m = dateObj.getMonth() + 1;
  return `${d < 10 ? '0' : ''}${d}.${m < 10 ? '0' : ''}${m}.${dateObj.getFullYear()}`;
};
const StarNode = ({ task, scaleRef, onDragMove, onDragEnd, onToggle }) => {
  const startPos = useRef({ x: task.x, y: task.y });
  const latestPos = useRef({ x: task.x, y: task.y });
  latestPos.current = { x: task.x, y: task.y };

  const callbacks = useRef({ onDragMove, onDragEnd, onToggle });
  callbacks.current = { onDragMove, onDragEnd, onToggle };

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pObj = PRIORITIES.find((p) => p.id === task.priority) || PRIORITIES[0];
  const nodeColor = task.completed ? '#22C55E' : pObj.color;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.45, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1400, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startPos.current = { ...latestPos.current };
      },
      onPanResponderMove: (_, gesture) => {
        const s = scaleRef.current || 1;
        const newX = startPos.current.x + gesture.dx / s;
        const newY = startPos.current.y + gesture.dy / s;
        callbacks.current.onDragMove(task.id, newX, newY);
      },
      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dx) < 6 && Math.abs(gesture.dy) < 6) {
          callbacks.current.onToggle(task.id);
        } else {
          const s = scaleRef.current || 1;
          const newX = startPos.current.x + gesture.dx / s;
          const newY = startPos.current.y + gesture.dy / s;
          callbacks.current.onDragEnd(task.id, newX, newY);
        }
      },
    })
  ).current;

  return (
    <View {...panResponder.panHandlers} style={[styles.starWrapper, { left: task.x, top: task.y }]}>
      <View style={styles.starTouch}>
        <View style={styles.glowContainer}>
          <Animated.View style={[styles.pulseRing, { backgroundColor: nodeColor, transform: [{ scale: pulseAnim }] }]} />
          <View style={[styles.coreCircle, { backgroundColor: nodeColor, shadowColor: nodeColor }]} />
        </View>
        <Text style={styles.starLabel} numberOfLines={2}>{task.title}</Text>
      </View>
    </View>
  );
};
export default function App() {
  const [tasks, setTasks] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [activeTab, setActiveTab] = useState('list');
  const [selectedCategory, setSelectedCategory] = useState('Все');
  const [sortByPriority, setSortByPriority] = useState(false);

  const [showSplash, setShowSplash] = useState(true);
  const splashOpacity = useRef(new Animated.Value(1)).current;

  const [modalVisible, setModalVisible] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Учеба');
  const [priority, setPriority] = useState('normal');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [calMonth, setCalMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(formatDate(new Date()));
  const [selectedHour, setSelectedHour] = useState('12:00');
  const [parentId, setParentId] = useState(null);
  const [attachedFile, setAttachedFile] = useState(null);

  const [catPanelOpen, setCatPanelOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CAT_COLORS[0]);

  const [catBotVisible, setCatBotVisible] = useState(false);
  const [voiceText, setVoiceText] = useState('');

  const [onboardingVisible, setOnboardingVisible] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [donateVisible, setDonateVisible] = useState(false);

  const [spaceOffset, setSpaceOffset] = useState({ x: 0, y: 0 });
  const [spaceScale, setSpaceScale] = useState(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  const scaleRef = useRef(1);
  const spaceStart = useRef({ x: 0, y: 0 });
  const pinchStartDist = useRef(null);
  const pinchStartScale = useRef(1);

  const resetCamera = () => {
    offsetRef.current = { x: 0, y: 0 };
    scaleRef.current = 1;
    setSpaceOffset({ x: 0, y: 0 });
    setSpaceScale(1);
  };
  const spacePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length >= 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          pinchStartDist.current = Math.max(10, Math.hypot(dx, dy));
          pinchStartScale.current = scaleRef.current;
        } else {
          pinchStartDist.current = null;
          spaceStart.current = { ...offsetRef.current };
        }
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length >= 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          const dist = Math.hypot(dx, dy);
          if (!pinchStartDist.current) {
            pinchStartDist.current = Math.max(10, dist);
            pinchStartScale.current = scaleRef.current;
            return;
          }
          const nextScale = Math.max(0.3, Math.min(2.5, pinchStartScale.current * (dist / pinchStartDist.current)));
          scaleRef.current = nextScale;
          setSpaceScale(nextScale);
        } else if (touches.length === 1 && !pinchStartDist.current) {
          const nextX = spaceStart.current.x + gesture.dx;
          const nextY = spaceStart.current.y + gesture.dy;
          offsetRef.current = { x: nextX, y: nextY };
          setSpaceOffset({ x: nextX, y: nextY });
        }
      },
      onPanResponderRelease: () => {
        pinchStartDist.current = null;
      },
    })
  ).current;

  useEffect(() => {
    loadData();
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start(() => setShowSplash(false));
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  const loadData = async () => {
    try {
      const savedTasks = await AsyncStorage.getItem(TASKS_KEY);
      const savedCats = await AsyncStorage.getItem(CATS_KEY);
      const hasOnboarded = await AsyncStorage.getItem(ONBOARDING_KEY);
      if (savedTasks) setTasks(JSON.parse(savedTasks));
      if (savedCats) setCategories(JSON.parse(savedCats));
      if (!hasOnboarded) setOnboardingVisible(true);
    } catch (e) { console.log(e); }
  };

  const finishOnboarding = async () => {
    setOnboardingVisible(false);
    setOnboardingStep(0);
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
  };

  const saveTasks = async (newTasks) => {
    try {
      setTasks(newTasks);
      await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(newTasks));
    } catch (e) { console.log(e); }
  };

  const saveCategories = async (newCats) => {
    try {
      setCategories(newCats);
      await AsyncStorage.setItem(CATS_KEY, JSON.stringify(newCats));
    } catch (e) { console.log(e); }
  };

  const pickDocument = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        setAttachedFile({ name: res.assets[0].name, uri: res.assets[0].uri });
      }
    } catch (e) { console.log(e); }
  };

  const openAttachedFile = async (fileObj) => {
    if (!fileObj?.uri) return;
    try {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(fileObj.uri);
    } catch (e) { console.log(e); }
  };
  const handleCatCreateTask = () => {
    if (!voiceText.trim()) return;
    let cleanTitle = voiceText.trim();
    const lower = cleanTitle.toLowerCase();

    let detectedPriority = 'normal';
    if (lower.includes('срочно') || lower.includes('очень важно')) {
      detectedPriority = 'urgent';
      cleanTitle = cleanTitle.replace(/(очень важно|срочно)/gi, '');
    } else if (lower.includes('важно')) {
      detectedPriority = 'medium';
      cleanTitle = cleanTitle.replace(/важно/gi, '');
    }

    let detectedDate = null;
    const now = new Date();
    const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const monthNames = [
      'январ', 'феврал', 'март', 'апрел', 'ма', 'июн',
      'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'
    ];
    const weekDays = [
      { keys: ['воскресень'], day: 0 },
      { keys: ['понедельник'], day: 1 },
      { keys: ['вторник'], day: 2 },
      { keys: ['сред'], day: 3 },
      { keys: ['четверг'], day: 4 },
      { keys: ['пятниц'], day: 5 },
      { keys: ['суббот'], day: 6 },
    ];

    const dateMonthMatch = lower.match(/(\d{1,2})\s+(январ[ья]|феврал[ья]|марта?|апрел[ья]|ма[йя]|июн[ья]|июл[ья]|августа?|сентябр[ья]|октябр[ья]|ноябр[ья]|декабр[ья])/i);
    const numericDateMatch = lower.match(/(\d{1,2})[./](\d{1,2})/);
    const inDaysMatch = lower.match(/через\s+(\d{1,2})\s+(?:ден|дн)/i);

    if (dateMonthMatch) {
      const dayNum = parseInt(dateMonthMatch[1], 10);
      const mStr = dateMonthMatch[2].toLowerCase();
      const mIndex = monthNames.findIndex((m) => mStr.startsWith(m));
      if (mIndex !== -1) {
        let year = now.getFullYear();
        if (mIndex < now.getMonth()) year += 1;
        detectedDate = formatDate(new Date(year, mIndex, dayNum));
        cleanTitle = cleanTitle.replace(new RegExp(dateMonthMatch[0], 'i'), '');
      }
    } else if (numericDateMatch) {
      const dayNum = parseInt(numericDateMatch[1], 10);
      const monthNum = parseInt(numericDateMatch[2], 10) - 1;
      detectedDate = formatDate(new Date(now.getFullYear(), monthNum, dayNum));
      cleanTitle = cleanTitle.replace(numericDateMatch[0], '');
    } else if (inDaysMatch) {
      const addDays = parseInt(inDaysMatch[1], 10);
      targetDate.setDate(targetDate.getDate() + addDays);
      detectedDate = formatDate(targetDate);
      cleanTitle = cleanTitle.replace(new RegExp(inDaysMatch[0], 'i'), '');
    } else if (lower.includes('послезавтра')) {
      targetDate.setDate(targetDate.getDate() + 2);
      detectedDate = formatDate(targetDate);
      cleanTitle = cleanTitle.replace(/послезавтра/gi, '');
    } else if (lower.includes('завтра')) {
      targetDate.setDate(targetDate.getDate() + 1);
      detectedDate = formatDate(targetDate);
      cleanTitle = cleanTitle.replace(/завтра/gi, '');
    } else if (lower.includes('сегодня')) {
      detectedDate = formatDate(targetDate);
      cleanTitle = cleanTitle.replace(/сегодня/gi, '');
    } else {
      for (const wd of weekDays) {
        if (wd.keys.some((k) => lower.includes(k))) {
          let diff = wd.day - now.getDay();
          if (diff <= 0) diff += 7;
          targetDate.setDate(targetDate.getDate() + diff);
          detectedDate = formatDate(targetDate);
          cleanTitle = cleanTitle.replace(new RegExp(`(?:в|во)?\\s*${wd.keys[0]}[а-я]*`, 'gi'), '');
          break;
        }
      }
    }

    let detectedHour = null;
    const timeMatch = cleanTitle.match(/(?:в\s*)?(\d{1,2})(?::\d{2}|\s*час(?:а|ов)?)/i);
    if (timeMatch) {
      const h = Math.min(23, Math.max(0, parseInt(timeMatch[1], 10)));
      detectedHour = `${h < 10 ? '0' : ''}${h}:00`;
      if (!detectedDate) detectedDate = formatDate(now);
      cleanTitle = cleanTitle.replace(timeMatch[0], '');
    } else if (detectedDate) {
      detectedHour = '12:00';
    }

    let detectedCategory = categories[0]?.name || 'Учеба';
    categories.forEach((c) => {
      if (lower.includes(c.name.toLowerCase())) detectedCategory = c.name;
    });

    cleanTitle = cleanTitle.replace(/\s+/g, ' ').trim();
    if (!cleanTitle) cleanTitle = voiceText.trim();
    cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);

    const newTask = {
      id: Date.now().toString(),
      title: cleanTitle,
      category: detectedCategory,
      priority: detectedPriority,
      deadlineDate: detectedDate,
      deadlineHour: detectedHour,
      parentId: null,
      file: null,
      completed: false,
      x: 80 + Math.random() * 160,
      y: 100 + Math.random() * 200,
    };

    saveTasks([...tasks, newTask]);
    setVoiceText('');
    setCatBotVisible(false);
  };
  const handleAddCategory = () => {
    if (!newCatName.trim()) return;
    if (!categories.some((c) => c.name.toLowerCase() === newCatName.trim().toLowerCase())) {
      saveCategories([...categories, { name: newCatName.trim(), color: newCatColor }]);
      setCategory(newCatName.trim());
    }
    setNewCatName('');
    setCatPanelOpen(false);
  };

  const handleDeleteCategory = (catName) => {
    if (catName === 'Учеба' || catName === 'Личное') return;
    const updated = categories.filter((c) => c.name !== catName);
    saveCategories(updated);
    if (category === catName) setCategory('Учеба');
    if (selectedCategory === catName) setSelectedCategory('Все');
  };

  const openCreateModal = () => {
    const today = new Date();
    setEditingTaskId(null);
    setTitle('');
    setCategory(categories[0]?.name || 'Учеба');
    setPriority('normal');
    setHasDeadline(false);
    setCalMonth(today);
    setSelectedDate(formatDate(today));
    setSelectedHour('12:00');
    setParentId(null);
    setAttachedFile(null);
    setCatPanelOpen(false);
    setModalVisible(true);
  };

  const openEditModal = (task) => {
    const today = new Date();
    setEditingTaskId(task.id);
    setTitle(task.title);
    setCategory(task.category);
    setPriority(task.priority);
    setHasDeadline(!!task.deadlineDate);
    setCalMonth(today);
    setSelectedDate(task.deadlineDate || formatDate(today));
    setSelectedHour(task.deadlineHour || '12:00');
    setParentId(task.parentId || null);
    setAttachedFile(task.file || null);
    setCatPanelOpen(false);
    setModalVisible(true);
  };

  const handleSaveTask = () => {
    if (!title.trim()) return;
    const taskData = {
      title: title.trim(),
      category,
      priority,
      deadlineDate: hasDeadline ? selectedDate : null,
      deadlineHour: hasDeadline ? selectedHour : null,
      parentId,
      file: attachedFile,
    };

    if (editingTaskId) {
      saveTasks(tasks.map((t) => (t.id === editingTaskId ? { ...t, ...taskData } : t)));
    } else {
      saveTasks([...tasks, { id: Date.now().toString(), ...taskData, completed: false, x: 80 + Math.random() * 160, y: 100 + Math.random() * 200 }]);
    }
    setModalVisible(false);
  };

  const toggleTask = (id) => saveTasks(tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));

  const deleteTask = (id) => {
    saveTasks(tasks.filter((t) => t.id !== id).map((t) => (t.parentId === id ? { ...t, parentId: null } : t)));
  };

  const getCalendarDays = () => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const daysCount = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: daysCount }, (_, i) => ({ day: i + 1, dateStr: formatDate(new Date(year, month, i + 1)) }));
  };

  const getFilteredTasks = () => {
    let result = selectedCategory === 'Все' ? tasks : tasks.filter((t) => t.category === selectedCategory);
    if (sortByPriority) {
      result = [...result].sort((a, b) => (PRIORITIES.find((p) => p.id === b.priority)?.level || 1) - (PRIORITIES.find((p) => p.id === a.priority)?.level || 1));
    }
    return result;
  };

  const getDailyStats = () => {
    const groups = {};
    tasks.forEach((t) => {
      const key = t.deadlineDate || 'Без даты';
      if (!groups[key]) groups[key] = { total: 0, done: 0 };
      groups[key].total += 1;
      if (t.completed) groups[key].done += 1;
    });
    return Object.entries(groups);
  };
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={styles.headerTitle}>
          {activeTab === 'list' ? 'Мои задачи' : activeTab === 'stats' ? 'Прогресс по дням' : 'Карта звёзд'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity style={styles.centerBtn} onPress={() => { setOnboardingStep(0); setOnboardingVisible(true); }}>
            <Text style={styles.centerBtnText}>❓ Гид</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.centerBtn, { borderColor: '#EC4899' }]} onPress={() => setDonateVisible(true)}>
            <Text style={[styles.centerBtnText, { color: '#F472B6' }]}>❤️ Автор</Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === 'list' && (
        <View style={styles.content}>
          <View style={styles.filterRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
              <TouchableOpacity
                style={[styles.filterTab, selectedCategory === 'Все' && styles.filterTabActive]}
                onPress={() => setSelectedCategory('Все')}
              >
                <Text style={[styles.filterTabText, selectedCategory === 'Все' && styles.filterTabTextActive]}>Все</Text>
              </TouchableOpacity>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat.name}
                  style={[styles.filterTab, selectedCategory === cat.name && { backgroundColor: '#0EA5E9' }]}
                  onPress={() => setSelectedCategory(cat.name)}
                >
                  <Text style={[styles.filterTabText, selectedCategory === cat.name && styles.filterTabTextActive]}>
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={[styles.sortBtn, sortByPriority && styles.sortBtnActive]}
              onPress={() => setSortByPriority(!sortByPriority)}
            >
              <Text style={[styles.sortBtnText, sortByPriority && { color: '#38BDF8' }]}>
                {sortByPriority ? '↓ Важн.' : '⇅ Сорт.'}
              </Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={getFilteredTasks()}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 100 }}
            ListEmptyComponent={<Text style={styles.emptyText}>Задач пока нет. Нажми «+» или спроси котика!</Text>}
            renderItem={({ item }) => {
              const pColor = PRIORITIES.find((p) => p.id === item.priority)?.color || '#38BDF8';
              const catObj = categories.find((c) => c.name === item.category);
              const parentTask = tasks.find((t) => t.id === item.parentId);
              return (
                <View style={styles.card}>
                  <TouchableOpacity
                    style={[
                      styles.checkbox,
                      { borderColor: pColor },
                      item.completed && { backgroundColor: '#22C55E', borderColor: '#22C55E' },
                    ]}
                    onPress={() => toggleTask(item.id)}
                  >
                    {item.completed && <Text style={styles.checkmark}>✓</Text>}
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.cardTextContainer} onPress={() => openEditModal(item)}>
                    <Text style={[styles.cardTitle, item.completed && styles.cardTitleDone]}>{item.title}</Text>
                    <View style={styles.cardMetaRow}>
                      <View style={[styles.catBadge, { backgroundColor: (catObj?.color || '#38BDF8') + '25' }]}>
                        <Text style={[styles.catBadgeText, { color: catObj?.color || '#38BDF8' }]}>{item.category}</Text>
                      </View>
                      {item.deadlineDate && <Text style={styles.cardSub}>⏰ {item.deadlineDate} в {item.deadlineHour}</Text>}
                      {parentTask && <Text style={styles.cardSub}>🔗 {parentTask.title}</Text>}
                    </View>
                    {item.file && (
                      <TouchableOpacity style={styles.fileBadge} onPress={() => openAttachedFile(item.file)}>
                        <Text style={styles.fileBadgeText} numberOfLines={1}>📎 {item.file.name}</Text>
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => deleteTask(item.id)} style={styles.deleteBtn}>
                    <Text style={styles.deleteBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        </View>
      )}

      {activeTab === 'stats' && (
        <ScrollView style={styles.content} contentContainerStyle={{ paddingBottom: 100 }}>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#0EA5E9' }]} />
              <Text style={styles.legendText}>Поставлено</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#22C55E' }]} />
              <Text style={styles.legendText}>Выполнено</Text>
            </View>
          </View>

          {getDailyStats().length === 0 ? (
            <Text style={styles.emptyText}>Добавь задачи с датами, чтобы увидеть диаграмму!</Text>
          ) : (
            <View style={styles.chartCard}>
              {getDailyStats().map(([dateLabel, stat]) => {
                const maxVal = Math.max(...getDailyStats().map(([, s]) => s.total), 1);
                const totalPercent = Math.round((stat.total / maxVal) * 100);
                const donePercent = Math.round((stat.done / maxVal) * 100);
                const rate = Math.round((stat.done / stat.total) * 100);
                return (
                  <View key={dateLabel} style={styles.chartRow}>
                    <View style={styles.chartHeader}>
                      <Text style={styles.chartDate}>{dateLabel}</Text>
                      <Text style={styles.chartNumbers}>{stat.done} из {stat.total} ({rate}%)</Text>
                    </View>
                    <View style={styles.barTrack}><View style={[styles.barTotal, { width: `${totalPercent}%` }]} /></View>
                    <View style={[styles.barTrack, { marginTop: 5 }]}><View style={[styles.barDone, { width: `${donePercent}%` }]} /></View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}
      {activeTab === 'graph' && (
        <View style={styles.spaceContainer} {...spacePanResponder.panHandlers}>
          <View style={styles.spaceTopBar}>
            <Text style={styles.spaceHint}>1 палец — полёт • 2 пальца — масштаб</Text>
            <TouchableOpacity style={styles.centerBtn} onPress={resetCamera}>
              <Text style={styles.centerBtnText}>🎯 Центр</Text>
            </TouchableOpacity>
          </View>

          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            {BG_STARS.map((s) => (
              <Circle key={s.id} cx={s.cx} cy={s.cy} r={s.r} fill="#FFFFFF" opacity={s.opacity} />
            ))}
          </Svg>

          <View
            style={[
              styles.spaceCanvas,
              {
                transformOrigin: 'left top',
                transform: [{ translateX: spaceOffset.x }, { translateY: spaceOffset.y }, { scale: spaceScale }],
              },
            ]}
          >
                        {tasks.map((task) => {
              if (!task.parentId) return null;
              const parent = tasks.find((p) => p.id === task.parentId);
              if (!parent) return null;
              const x1 = parent.x + 50;
              const y1 = parent.y + 22;
              const x2 = task.x + 50;
              const y2 = task.y + 22;
              const minX = Math.min(x1, x2) - 10;
              const minY = Math.min(y1, y2) - 10;
              const w = Math.abs(x2 - x1) + 20;
              const h = Math.abs(y2 - y1) + 20;
              return (
                <Svg
                  key={task.id}
                  pointerEvents="none"
                  style={{ position: 'absolute', left: minX, top: minY, width: w, height: h }}
                >
                  <Line
                    x1={x1 - minX}
                    y1={y1 - minY}
                    x2={x2 - minX}
                    y2={y2 - minY}
                    stroke="#38BDF8"
                    strokeOpacity="0.85"
                    strokeWidth="2.5"
                  />
                </Svg>
              );
            })}

            {tasks.map((task) => (
              <StarNode
                key={task.id}
                task={task}
                scaleRef={scaleRef}
                onDragMove={(id, x, y) => setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, x, y } : t)))}
                onDragEnd={(id, x, y) => saveTasks(tasks.map((t) => (t.id === id ? { ...t, x, y } : t)))}
                onToggle={toggleTask}
              />
            ))}
          </View>
        </View>
      )}

      {activeTab !== 'stats' && (
        <>
          <TouchableOpacity style={styles.catFab} onPress={() => setCatBotVisible(true)}>
            <Text style={styles.catFabEmoji}>🐱</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.fab} onPress={openCreateModal}>
            <Text style={styles.fabText}>+</Text>
          </TouchableOpacity>
        </>
      )}

      <View style={styles.bottomNav}>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('list')}>
          <Text style={[styles.navText, activeTab === 'list' && styles.navTextActive]}>Список дел</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('stats')}>
          <Text style={[styles.navText, activeTab === 'stats' && styles.navTextActive]}>Прогресс</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('graph')}>
          <Text style={[styles.navText, activeTab === 'graph' && styles.navTextActive]}>Граф связей</Text>
        </TouchableOpacity>
      </View>
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{editingTaskId ? 'Редактировать задачу' : 'Новая задача'}</Text>
              <TextInput style={styles.input} placeholder="Название задачи..." placeholderTextColor="#9CA3AF" value={title} onChangeText={setTitle} />

              <Text style={styles.label}>Прикрепить файл:</Text>
              <View style={styles.fileRow}>
                <TouchableOpacity style={styles.attachBtn} onPress={pickDocument}>
                  <Text style={styles.attachBtnText}>{attachedFile ? `📎 ${attachedFile.name}` : '📎 Выбрать файл с телефона'}</Text>
                </TouchableOpacity>
                {attachedFile && (
                  <TouchableOpacity onPress={() => setAttachedFile(null)} style={styles.removeFileBtn}>
                    <Text style={styles.deleteBtnText}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>

              <Text style={styles.label}>Категория (зажми свою, чтобы удалить):</Text>
              <View style={styles.row}>
                {categories.map((cat) => {
                  const isCustom = cat.name !== 'Учеба' && cat.name !== 'Личное';
                  return (
                    <TouchableOpacity
                      key={cat.name}
                      style={[styles.chip, { borderColor: cat.color }, category === cat.name && { backgroundColor: '#0EA5E9', borderColor: '#0EA5E9' }]}
                      onPress={() => setCategory(cat.name)}
                      onLongPress={() => handleDeleteCategory(cat.name)}
                    >
                      <Text style={{ color: category === cat.name ? '#FFF' : cat.color, fontWeight: '600', fontSize: 13 }}>
                        {cat.name}{isCustom ? ' ✕' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity style={styles.addCatChip} onPress={() => setCatPanelOpen(!catPanelOpen)}>
                  <Text style={styles.addCatChipText}>+ Своя</Text>
                </TouchableOpacity>
              </View>

              {catPanelOpen && (
                <View style={styles.calendarBox}>
                  <Text style={styles.label}>Название новой категории:</Text>
                  <TextInput style={styles.input} placeholder="Например: Спорт, Проект..." placeholderTextColor="#9CA3AF" value={newCatName} onChangeText={setNewCatName} />
                  <Text style={styles.label}>Выбери цвет:</Text>
                  <View style={styles.row}>
                    {CAT_COLORS.map((c) => (
                      <TouchableOpacity key={c} style={[styles.colorCircle, { backgroundColor: c }, newCatColor === c && styles.colorCircleActive]} onPress={() => setNewCatColor(c)} />
                    ))}
                  </View>
                  <View style={styles.modalActions}>
                    <TouchableOpacity style={styles.cancelBtn} onPress={() => setCatPanelOpen(false)}><Text style={styles.cancelBtnText}>Отмена</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.saveBtn} onPress={handleAddCategory}><Text style={styles.saveBtnText}>Добавить</Text></TouchableOpacity>
                  </View>
                </View>
              )}

              <Text style={styles.label}>Важность:</Text>
              <View style={styles.row}>
                {PRIORITIES.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.chip, { borderColor: p.color }, priority === p.id && { backgroundColor: p.color }]}
                    onPress={() => setPriority(p.id)}
                  >
                    <Text style={{ color: priority === p.id ? '#FFF' : p.color, fontWeight: '600', fontSize: 13 }}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.deadlineToggleRow}>
                <Text style={styles.label}>Дедлайн (календарь и час):</Text>
                <TouchableOpacity style={[styles.toggleBtn, hasDeadline && styles.toggleBtnActive]} onPress={() => setHasDeadline(!hasDeadline)}>
                  <Text style={hasDeadline ? styles.chipTextActive : styles.chipText}>{hasDeadline ? 'Включен' : 'Без срока'}</Text>
                </TouchableOpacity>
              </View>

              {hasDeadline && (
                <View style={styles.calendarBox}>
                  <View style={styles.calHeader}>
                    <TouchableOpacity onPress={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}><Text style={styles.calNav}>◀</Text></TouchableOpacity>
                    <Text style={styles.calMonthTitle}>{MONTHS[calMonth.getMonth()]} {calMonth.getFullYear()}</Text>
                    <TouchableOpacity onPress={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}><Text style={styles.calNav}>▶</Text></TouchableOpacity>
                  </View>
                  <View style={styles.calGrid}>
                    {getCalendarDays().map((d) => (
                      <TouchableOpacity key={d.dateStr} style={[styles.calDay, selectedDate === d.dateStr && styles.calDayActive]} onPress={() => setSelectedDate(d.dateStr)}>
                        <Text style={[styles.calDayText, selectedDate === d.dateStr && { color: '#FFF' }]}>{d.day}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={[styles.label, { marginTop: 10 }]}>Выбери час:</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {HOURS.map((h) => (
                      <TouchableOpacity key={h} style={[styles.hourChip, selectedHour === h && styles.chipActive]} onPress={() => setSelectedHour(h)}>
                        <Text style={selectedHour === h ? styles.chipTextActive : styles.chipText}>{h}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              <Text style={styles.label}>Привязать к звезде графа:</Text>
              <View style={styles.row}>
                <TouchableOpacity style={[styles.chip, parentId === null && styles.chipActive]} onPress={() => setParentId(null)}>
                  <Text style={parentId === null ? styles.chipTextActive : styles.chipText}>Без связи</Text>
                </TouchableOpacity>
                {tasks.filter((t) => t.id !== editingTaskId).map((t) => (
                  <TouchableOpacity key={t.id} style={[styles.chip, parentId === t.id && styles.chipActive]} onPress={() => setParentId(t.id)}>
                    <Text numberOfLines={1} style={parentId === t.id ? styles.chipTextActive : styles.chipText}>{t.title}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}><Text style={styles.cancelBtnText}>Отмена</Text></TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSaveTask}><Text style={styles.saveBtnText}>Сохранить</Text></TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
      <Modal visible={catBotVisible} animationType="fade" transparent>
        <View style={styles.statsOverlay}>
          <View style={styles.statsBox}>
            <View style={styles.catHeader}>
              <Text style={styles.catAvatarBig}>🐱</Text>
              <View style={styles.catBubble}>
                <Text style={styles.catBubbleText}>Мяу! Нажми на поле ниже, включи 🎙 микрофон на клавиатуре iPhone и продиктуй дело. Например: «В пятницу в 18:00 сделать физику срочно»</Text>
              </View>
            </View>
            <TextInput style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]} placeholder="Нажми сюда и надиктуй голосом..." placeholderTextColor="#9CA3AF" multiline autoFocus value={voiceText} onChangeText={setVoiceText} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setCatBotVisible(false)}><Text style={styles.cancelBtnText}>Закрыть</Text></TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleCatCreateTask}><Text style={styles.saveBtnText}>Создать задачу 🐾</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!showSplash && onboardingVisible} animationType="fade" transparent>
        <View style={styles.statsOverlay}>
          <View style={styles.statsBox}>
            <Text style={{ fontSize: 42, textAlign: 'center', marginBottom: 10 }}>
              {onboardingStep === 0 ? '🚀' : onboardingStep === 1 ? '🌌' : '🐱'}
            </Text>
            <Text style={[styles.modalTitle, { textAlign: 'center' }]}>
              {onboardingStep === 0 && 'Добро пожаловать в Zadachnik!'}
              {onboardingStep === 1 && 'Космический граф связей'}
              {onboardingStep === 2 && 'Умный котик-ассистент'}
            </Text>
            <Text style={{ color: '#D1D5DB', fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 20 }}>
              {onboardingStep === 0 && 'Создавай задачи, назначай точный час в календаре, прикрепляй файлы и следи за прогрессом по дням.'}
              {onboardingStep === 1 && 'Связывай подзадачи с главной целью, двигай пульсирующие звёзды пальцем и меняй масштаб двумя пальцами.'}
              {onboardingStep === 2 && 'Нажми на котика справа внизу, включи микрофон на клавиатуре и продиктуй дело — он сам распознает дату, время и важность!'}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <TouchableOpacity style={styles.cancelBtn} onPress={finishOnboarding}>
                <Text style={styles.cancelBtnText}>Пропустить</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={() => (onboardingStep < 2 ? setOnboardingStep(onboardingStep + 1) : finishOnboarding())}>
                <Text style={styles.saveBtnText}>{onboardingStep < 2 ? 'Далее →' : 'Начать! 🎉'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={donateVisible} animationType="fade" transparent>
        <View style={styles.statsOverlay}>
          <View style={styles.statsBox}>
            <Text style={{ fontSize: 40, textAlign: 'center', marginBottom: 8 }}>☕️</Text>
            <Text style={[styles.modalTitle, { textAlign: 'center' }]}>Поддержать автора</Text>
            <Text style={{ color: '#D1D5DB', fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 14 }}>
              Приложение Zadachnik создано независимым разработчиком. Если оно помогает тебе в учёбе и делах, ты можешь угостить автора кофе!
              p.s: Связь со мной: @Immortalityzv, приложение еще в разработке!
            </Text>
            <View style={{ backgroundColor: '#1E1E22', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#38BDF8', marginBottom: 16 }}>
              <Text style={{ color: '#9CA3AF', fontSize: 12, textAlign: 'center' }}>Перевод по СБП / Карта / CloudTips:</Text>
              <Text style={{ color: '#38BDF8', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 4 }} selectable>
                +7 (908) 347-66-85 (Т-Банк / Сбер)
                https://pay.cloudtips.ru/p/8c00cca7
              </Text>
            </View>
            <TouchableOpacity style={[styles.saveBtn, { alignItems: 'center' }]} onPress={() => setDonateVisible(false)}>
              <Text style={styles.saveBtnText}>Спасибо! Закрыть</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
                  {showSplash && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: Dimensions.get('window').width,
            height: Dimensions.get('window').height,
            backgroundColor: '#050811',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 99999,
            elevation: 999,
            opacity: splashOpacity,
          }}
        >
          <Image
            source={require('./assets/logo.png')}
            style={{ width: 150, height: 150, borderRadius: 34, marginBottom: 16 }}
          />
          <Text style={styles.splashTitle}>Zadachnik</Text>
          <Text style={styles.splashSub}>Твоя вселенная задач</Text>
        </Animated.View>
      )}
</SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1E1E22' },
  header: { padding: 18, backgroundColor: '#26262B', borderBottomWidth: 1, borderBottomColor: '#34343B' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#F3F4F6' },
  content: { flex: 1, padding: 16 },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 8 },
  tabs: { flexDirection: 'row', gap: 6, paddingRight: 8 },
  filterTab: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#2E2E34' },
  filterTabActive: { backgroundColor: '#0EA5E9' },
  filterTabText: { color: '#9CA3AF', fontWeight: '600', fontSize: 13 },
  filterTabTextActive: { color: '#FFFFFF' },
  sortBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: '#3F3F46', backgroundColor: '#26262B' },
  sortBtnActive: { borderColor: '#0EA5E9', backgroundColor: '#0C4A6E' },
  sortBtnText: { fontSize: 12, color: '#D1D5DB', fontWeight: '600' },
  emptyText: { textAlign: 'center', color: '#6B7280', marginTop: 60, fontSize: 15 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#27272C', padding: 14, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: '#323238' },
  checkbox: { width: 24, height: 24, borderRadius: 12, borderWidth: 2.5, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  checkmark: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  cardTextContainer: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#F3F4F6' },
  cardTitleDone: { textDecorationLine: 'line-through', color: '#22C55E' },
  cardMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 },
  catBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  catBadgeText: { fontSize: 11, fontWeight: '700' },
  cardSub: { fontSize: 11, color: '#9CA3AF' },
  fileBadge: { marginTop: 6, backgroundColor: '#1E293B', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#38BDF8' },
  fileBadgeText: { color: '#38BDF8', fontSize: 11, fontWeight: '600', maxWidth: 200 },
  deleteBtn: { padding: 6 },
  deleteBtnText: { color: '#6B7280', fontSize: 16, fontWeight: 'bold' },
  legendRow: { flexDirection: 'row', gap: 16, marginBottom: 14, backgroundColor: '#27272C', padding: 12, borderRadius: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendText: { fontSize: 13, fontWeight: '600', color: '#D1D5DB' },
  chartCard: { backgroundColor: '#27272C', padding: 16, borderRadius: 16 },
  chartRow: { marginBottom: 16 },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  chartDate: { fontSize: 14, fontWeight: '700', color: '#F3F4F6' },
  chartNumbers: { fontSize: 13, fontWeight: '600', color: '#9CA3AF' },
  barTrack: { height: 10, backgroundColor: '#18181B', borderRadius: 5, overflow: 'hidden' },
  barTotal: { height: '100%', backgroundColor: '#0EA5E9', borderRadius: 5 },
  barDone: { height: '100%', backgroundColor: '#22C55E', borderRadius: 5 },
  spaceContainer: { flex: 1, backgroundColor: '#050811', overflow: 'hidden' },
  spaceTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#0F172A', zIndex: 20 },
  spaceHint: { color: '#94A3B8', fontSize: 12 },
  centerBtn: { backgroundColor: '#1E293B', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#38BDF8' },
  centerBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  spaceCanvas: { flex: 1, overflow: 'visible' },
  infiniteSvg: { position: 'absolute', left: -5000, top: -5000, width: 10000, height: 10000 },
  starWrapper: { position: 'absolute', width: 100, alignItems: 'center' },
  starTouch: { alignItems: 'center' },
  glowContainer: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  pulseRing: { position: 'absolute', width: 26, height: 26, borderRadius: 13, opacity: 0.35 },
  coreCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#FFFFFF', shadowOpacity: 0.9, shadowRadius: 8, elevation: 6 },
  starLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 2, textShadowColor: '#000', textShadowRadius: 4 },
  catFab: { position: 'absolute', right: 20, bottom: 155, width: 52, height: 52, borderRadius: 26, backgroundColor: '#334155', borderWidth: 2, borderColor: '#38BDF8', justifyContent: 'center', alignItems: 'center', elevation: 6 },
  catFabEmoji: { fontSize: 26 },
  fab: { position: 'absolute', right: 20, bottom: 85, width: 58, height: 58, borderRadius: 29, backgroundColor: '#0EA5E9', justifyContent: 'center', alignItems: 'center', elevation: 6 },
  fabText: { color: '#FFFFFF', fontSize: 30, lineHeight: 32 },
  bottomNav: { flexDirection: 'row', backgroundColor: '#26262B', borderTopWidth: 1, borderTopColor: '#34343B', height: 65 },
  navItem: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  navText: { fontSize: 13, fontWeight: '600', color: '#9CA3AF' },
  navTextActive: { color: '#38BDF8', fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalScroll: { flexGrow: 1, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#26262B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  modalTitle: { fontSize: 19, fontWeight: '700', marginBottom: 12, color: '#F3F4F6' },
  input: { borderWidth: 1, borderColor: '#3F3F46', backgroundColor: '#1E1E22', borderRadius: 12, padding: 12, fontSize: 15, marginBottom: 12, color: '#F3F4F6' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  attachBtn: { flex: 1, backgroundColor: '#1E1E22', borderWidth: 1, borderStyle: 'dashed', borderColor: '#38BDF8', padding: 10, borderRadius: 10 },
  attachBtnText: { color: '#38BDF8', fontSize: 13, fontWeight: '600' },
  removeFileBtn: { padding: 8 },
  label: { fontSize: 13, fontWeight: '600', color: '#9CA3AF', marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: { paddingVertical: 6, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: '#3F3F46', backgroundColor: '#1E1E22', maxWidth: 140 },
  addCatChip: { paddingVertical: 6, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#38BDF8' },
  addCatChipText: { color: '#38BDF8', fontWeight: '700', fontSize: 13 },
  chipActive: { backgroundColor: '#0EA5E9', borderColor: '#0EA5E9' },
  chipText: { color: '#D1D5DB', fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  deadlineToggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  toggleBtn: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#34343B' },
  toggleBtnActive: { backgroundColor: '#0EA5E9' },
  calendarBox: { backgroundColor: '#1E1E22', padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#34343B', marginBottom: 12 },
  calHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  calNav: { fontSize: 18, color: '#38BDF8', paddingHorizontal: 10 },
  calMonthTitle: { fontSize: 15, fontWeight: '700', color: '#F3F4F6' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  calDay: { width: '13%', aspectRatio: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 8, backgroundColor: '#27272C' },
  calDayActive: { backgroundColor: '#0EA5E9' },
  calDayText: { fontSize: 12, fontWeight: '600', color: '#D1D5DB' },
  hourChip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#27272C', borderWidth: 1, borderColor: '#3F3F46' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 6 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 16 },
  cancelBtnText: { color: '#9CA3AF', fontWeight: '600', fontSize: 15 },
  saveBtn: { backgroundColor: '#0EA5E9', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12 },
  saveBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  statsOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
  statsBox: { backgroundColor: '#26262B', borderRadius: 20, padding: 20 },
  catHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  catAvatarBig: { fontSize: 42 },
  catBubble: { flex: 1, backgroundColor: '#1E1E22', padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#38BDF8' },
  catBubbleText: { color: '#E2E8F0', fontSize: 13, lineHeight: 18 },
  colorCircle: { width: 32, height: 32, borderRadius: 16 },
  colorCircleActive: { borderWidth: 3, borderColor: '#FFFFFF' },
  splashOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#050811', justifyContent: 'center', alignItems: 'center', zIndex: 9999 },
  logoCircle: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#1E293B', marginBottom: 18, shadowColor: '#38BDF8', shadowOpacity: 0.4, shadowRadius: 16, elevation: 10 },
  splashTitle: { fontSize: 18, fontWeight: '700', color: '#38BDF8', letterSpacing: 6, marginTop: 4 },
  splashSub: { fontSize: 13, color: '#94A3B8', marginTop: 6, letterSpacing: 0.5 },
});
