import { useEffect, useState } from 'react';
import axios from 'axios';
import {
  LayoutDashboard, CheckSquare, FolderKanban, Plus, Search,
  LogOut, Trash2, Pencil, CalendarDays, X, Menu, ListTodo
} from 'lucide-react';
import './style.css';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL + '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url.includes('/auth/')) {
      original._retry = true;
      try {
        const refreshToken = localStorage.getItem('refreshToken');
        const { data } = await api.post('/auth/refresh', { refreshToken });
        localStorage.setItem('accessToken', data.data.accessToken);
        localStorage.setItem('refreshToken', data.data.refreshToken);
        original.headers.Authorization = `Bearer ${data.data.accessToken}`;
        return api(original);
      } catch {
        localStorage.clear();
        window.location.reload();
      }
    }
    return Promise.reject(error);
  }
);

const statusNames = { TODO: 'К выполнению', IN_PROGRESS: 'В процессе', DONE: 'Готово' };
const priorityNames = { LOW: 'Низкий', MEDIUM: 'Средний', HIGH: 'Высокий' };

function App() {
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ email: '', password: '', name: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activeProject, setActiveProject] = useState('all');
  const [filter, setFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState('tasks');
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskForm, setTaskForm] = useState({
    title: '', description: '', projectId: '', status: 'TODO',
    priority: 'MEDIUM', dueDate: ''
  });
  const [projectForm, setProjectForm] = useState({ title: '', description: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) { setLoading(false); return; }
    api.get('/auth/me')
      .then(({ data }) => setUser(data.data))
      .catch(() => localStorage.clear())
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user) loadData();
  }, [user]);

  async function loadData() {
    try {
      const [p, t] = await Promise.all([
        api.get('/projects?limit=100'),
        api.get('/tasks?limit=100&sortBy=createdAt&order=desc')
      ]);
      setProjects(p.data.data);
      setTasks(t.data.data);
    } catch (e) {
      setError(e.response?.data?.message || 'Не удалось загрузить данные');
    }
  }

  async function handleAuth(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      const { data } = await api.post(endpoint, authForm);
      localStorage.setItem('accessToken', data.data.accessToken);
      localStorage.setItem('refreshToken', data.data.refreshToken);
      setUser(data.data.user);
    } catch (e) {
      setError(e.response?.data?.message || 'Проверьте введённые данные');
    } finally { setBusy(false); }
  }

  async function logout() {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) await api.post('/auth/logout', { refreshToken });
    } catch {}
    localStorage.clear();
    setUser(null);
    setTasks([]);
    setProjects([]);
  }

  function openNewTask() {
    setEditingTask(null);
    setTaskForm({
      title: '', description: '',
      projectId: activeProject !== 'all' ? activeProject : (projects[0]?.id || ''),
      status: 'TODO', priority: 'MEDIUM', dueDate: ''
    });
    setShowTaskForm(true);
  }

  function openEditTask(task) {
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description || '',
      projectId: task.projectId,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ? task.dueDate.slice(0, 10) : ''
    });
    setShowTaskForm(true);
  }

  async function saveTask(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = {
        ...taskForm,
        projectId: Number(taskForm.projectId),
        dueDate: taskForm.dueDate ? new Date(taskForm.dueDate).toISOString() : undefined
      };
      if (!body.dueDate) delete body.dueDate;
      if (editingTask) {
        delete body.projectId;
        await api.patch(`/tasks/${editingTask.id}`, body);
      } else {
        await api.post('/tasks', body);
      }
      setShowTaskForm(false);
      await loadData();
    } catch (e) {
      setError(e.response?.data?.message || 'Не удалось сохранить задачу');
    } finally { setBusy(false); }
  }

  async function deleteTask(id) {
    if (!confirm('Удалить эту задачу?')) return;
    try { await api.delete(`/tasks/${id}`); await loadData(); }
    catch (e) { setError(e.response?.data?.message || 'Не удалось удалить задачу'); }
  }

  async function saveProject(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/projects', projectForm);
      setProjectForm({ title: '', description: '' });
      setShowProjectForm(false);
      await loadData();
    } catch (e) {
      setError(e.response?.data?.message || 'Не удалось создать проект');
    } finally { setBusy(false); }
  }

  async function deleteProject(project) {
    if (!confirm(`Удалить проект «${project.title}» и все его задачи?`)) return;
    try {
      await api.delete(`/projects/${project.id}`);
      if (String(activeProject) === String(project.id)) setActiveProject('all');
      await loadData();
    } catch (e) { setError(e.response?.data?.message || 'Не удалось удалить проект'); }
  }

  const visibleTasks = tasks.filter((task) => {
    const matchesProject = activeProject === 'all' || String(task.projectId) === String(activeProject);
    const matchesStatus = filter === 'ALL' || task.status === filter;
    const matchesPriority = priorityFilter === 'ALL' || task.priority === priorityFilter;
    const matchesSearch = task.title.toLowerCase().includes(search.toLowerCase());
    return matchesProject && matchesStatus && matchesPriority && matchesSearch;
  });

  const completed = tasks.filter(t => t.status === 'DONE').length;
  const inProgress = tasks.filter(t => t.status === 'IN_PROGRESS').length;
  const todo = tasks.filter(t => t.status === 'TODO').length;
  const projectName = (id) => projects.find(p => p.id === id)?.title || 'Без проекта';

  if (loading) return <div className="loading-screen">Загружаем Taskflow...</div>;

  if (!user) return (
    <main className="auth-page">
      <div className="auth-decoration decor-one" />
      <div className="auth-decoration decor-two" />
      <section className="auth-card">
        <div className="brand"><span className="brand-icon"><CheckSquare size={22}/></span> taskflow</div>
        <p className="eyebrow">ТВОЁ ПРОСТРАНСТВО ДЛЯ РАБОТЫ</p>
        <h1>{authMode === 'login' ? 'С возвращением' : 'Создай аккаунт'}</h1>
        <p className="muted">{authMode === 'login' ? 'Войди, чтобы продолжить работу над задачами.' : 'Зарегистрируйся и организуй свои дела.'}</p>
        <form onSubmit={handleAuth} className="form-stack">
          {authMode === 'register' && <label>Имя<input required minLength="2" placeholder="Как тебя зовут?" value={authForm.name} onChange={e => setAuthForm({...authForm, name:e.target.value})}/></label>}
          <label>Email<input required type="email" placeholder="name@example.com" value={authForm.email} onChange={e => setAuthForm({...authForm, email:e.target.value})}/></label>
          <label>Пароль<input required minLength="6" type="password" placeholder="Минимум 6 символов" value={authForm.password} onChange={e => setAuthForm({...authForm, password:e.target.value})}/></label>
          {error && <div className="error">{error}</div>}
          <button className="primary-btn full" disabled={busy}>{busy ? 'Подождите...' : authMode === 'login' ? 'Войти в аккаунт' : 'Зарегистрироваться'}</button>
        </form>
        <p className="switch-auth">{authMode === 'login' ? 'Ещё нет аккаунта?' : 'Уже есть аккаунт?'} <button onClick={() => {setAuthMode(authMode === 'login' ? 'register' : 'login');setError('')}}>{authMode === 'login' ? 'Регистрация' : 'Войти'}</button></p>
      </section>
      <div className="auth-footer">TASKFLOW · ПЛАНИРУЙ. ДЕЛАЙ. ДОСТИГАЙ.</div>
    </main>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon"><CheckSquare size={22}/></span> taskflow</div>
        <div className="side-label">МЕНЮ</div>
        <button className={`nav-item ${page === 'tasks' ? 'active' : ''}`} onClick={() => setPage('tasks')}><LayoutDashboard size={18}/> Все задачи</button>
        <button className={`nav-item ${page === 'projects' ? 'active' : ''}`} onClick={() => setPage('projects')}><FolderKanban size={18}/> Проекты</button>
        <div className="side-label project-label">МОИ ПРОЕКТЫ <button onClick={() => setShowProjectForm(true)} title="Добавить проект"><Plus size={16}/></button></div>
        <div className="project-list">
          {projects.map(p => <button key={p.id} className={`project-link ${String(activeProject) === String(p.id) ? 'selected' : ''}`} onClick={() => {setActiveProject(String(p.id));setPage('tasks')}}><span className="project-dot"/> <span>{p.title}</span></button>)}
          {!projects.length && <p className="empty-side">Пока нет проектов</p>}
        </div>
        <div className="sidebar-bottom">
          <div className="user-mini"><div className="avatar">{user.name?.[0]?.toUpperCase()}</div><div><b>{user.name}</b><small>{user.role === 'ADMIN' ? 'Администратор' : 'Пользователь'}</small></div></div>
          <button className="logout-btn" onClick={logout}><LogOut size={17}/> Выйти</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div><span className="breadcrumb">Рабочее пространство</span><span className="breadcrumb-sep">/</span><b>{page === 'projects' ? 'Проекты' : 'Задачи'}</b></div>
          <div className="top-user"><span>{user.name}</span><div className="avatar">{user.name?.[0]?.toUpperCase()}</div></div>
        </header>

        <div className="content-wrap">
          <div className="welcome-row">
            <div><p className="eyebrow">ТВОЙ ПЛАН НА СЕГОДНЯ</p><h1>{page === 'projects' ? 'Твои проекты' : 'Мои задачи'}<span className="heading-dot">.</span></h1><p className="muted">{page === 'projects' ? 'Организуй работу по направлениям.' : 'Маленькие шаги приводят к большим результатам.'}</p></div>
            {page === 'tasks' && <button className="primary-btn" onClick={openNewTask}><Plus size={18}/> Новая задача</button>}
            {page === 'projects' && <button className="primary-btn" onClick={() => setShowProjectForm(true)}><Plus size={18}/> Новый проект</button>}
          </div>

          {error && <div className="error global-error">{error}<button onClick={() => setError('')}><X size={16}/></button></div>}

          {page === 'tasks' ? <>
            <section className="stats-grid">
              <div className="stat-card"><div className="stat-top"><span>Всего задач</span><span className="stat-icon purple"><ListTodo size={18}/></span></div><strong>{tasks.length}</strong><small>Во всех проектах</small></div>
              <div className="stat-card"><div className="stat-top"><span>К выполнению</span><span className="stat-icon orange"><CalendarDays size={18}/></span></div><strong>{todo}</strong><small>Ждут твоего внимания</small></div>
              <div className="stat-card"><div className="stat-top"><span>В процессе</span><span className="stat-icon blue"><Pencil size={18}/></span></div><strong>{inProgress}</strong><small>Уже в работе</small></div>
              <div className="stat-card"><div className="stat-top"><span>Завершено</span><span className="stat-icon green"><CheckSquare size={18}/></span></div><strong>{completed}</strong><small>Отличная работа!</small></div>
            </section>

            <section className="tasks-panel">
              <div className="panel-heading"><div><h2>Список задач</h2><p className="muted">{visibleTasks.length} задач найдено</p></div><div className="search-box"><Search size={17}/><input placeholder="Поиск задач..." value={search} onChange={e => setSearch(e.target.value)}/></div></div>
              <div className="filters">
                <div className="status-tabs">
                  {[['ALL','Все'],['TODO','К выполнению'],['IN_PROGRESS','В процессе'],['DONE','Готово']].map(([value,label]) => <button key={value} className={filter === value ? 'chosen' : ''} onClick={() => setFilter(value)}>{label}</button>)}
                </div>
                <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}><option value="ALL">Все приоритеты</option><option value="HIGH">Высокий</option><option value="MEDIUM">Средний</option><option value="LOW">Низкий</option></select>
              </div>
              <div className="task-list">
                {visibleTasks.map(task => <article className="task-row" key={task.id}>
                  <button className={`task-check ${task.status === 'DONE' ? 'checked' : ''}`} onClick={async () => {await api.patch(`/tasks/${task.id}`, {status: task.status === 'DONE' ? 'TODO' : 'DONE'});loadData()}}>{task.status === 'DONE' && <CheckSquare size={15}/>}</button>
                  <div className="task-main"><h3 className={task.status === 'DONE' ? 'done-title' : ''}>{task.title}</h3><p>{task.description || projectName(task.projectId)}</p><div className="task-meta"><span className={`status-pill ${task.status.toLowerCase()}`}>{statusNames[task.status]}</span><span className={`priority-pill ${task.priority.toLowerCase()}`}>{priorityNames[task.priority]}</span><span className="project-tag">{projectName(task.projectId)}</span>{task.dueDate && <span className="due-date"><CalendarDays size={13}/> {new Date(task.dueDate).toLocaleDateString('ru-RU')}</span>}</div></div>
                  <div className="task-actions"><button title="Изменить" onClick={() => openEditTask(task)}><Pencil size={16}/></button><button title="Удалить" onClick={() => deleteTask(task.id)}><Trash2 size={16}/></button></div>
                </article>)}
                {!visibleTasks.length && <div className="empty-state"><div className="empty-icon"><CheckSquare size={26}/></div><h3>Здесь пока пусто</h3><p>Создай задачу или измени фильтры поиска.</p><button className="primary-btn" onClick={openNewTask}><Plus size={17}/> Создать задачу</button></div>}
              </div>
            </section>
          </> : <section className="project-grid">
            {projects.map(project => <article className="project-card" key={project.id}><div className="project-card-icon"><FolderKanban size={22}/></div><div className="project-card-actions"><button onClick={() => deleteProject(project)} title="Удалить проект"><Trash2 size={16}/></button></div><h3>{project.title}</h3><p>{project.description || 'Нет описания проекта'}</p><div className="project-card-bottom"><span>{tasks.filter(t => t.projectId === project.id).length} задач</span><button onClick={() => {setActiveProject(String(project.id));setPage('tasks')}}>Открыть задачи →</button></div></article>)}
            {!projects.length && <div className="empty-state"><h3>Создай первый проект</h3><p>Проекты помогут разделить задачи по направлениям.</p><button className="primary-btn" onClick={() => setShowProjectForm(true)}><Plus size={17}/> Новый проект</button></div>}
          </section>}
        </div>
      </main>

      {showTaskForm && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowTaskForm(false)}><form className="modal" onSubmit={saveTask}>
        <div className="modal-head"><div><p className="eyebrow">ЗАДАЧА</p><h2>{editingTask ? 'Редактировать задачу' : 'Новая задача'}</h2></div><button type="button" className="close-btn" onClick={() => setShowTaskForm(false)}><X/></button></div>
        <label>Название задачи<input required maxLength="150" placeholder="Например, подготовить презентацию" value={taskForm.title} onChange={e => setTaskForm({...taskForm,title:e.target.value})}/></label>
        <label>Описание<textarea maxLength="2000" rows="3" placeholder="Добавь детали..." value={taskForm.description} onChange={e => setTaskForm({...taskForm,description:e.target.value})}/></label>
        <label>Проект<select required value={taskForm.projectId} onChange={e => setTaskForm({...taskForm,projectId:e.target.value})}><option value="">Выбери проект</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <div className="modal-two"><label>Статус<select value={taskForm.status} onChange={e => setTaskForm({...taskForm,status:e.target.value})}><option value="TODO">К выполнению</option><option value="IN_PROGRESS">В процессе</option><option value="DONE">Готово</option></select></label><label>Приоритет<select value={taskForm.priority} onChange={e => setTaskForm({...taskForm,priority:e.target.value})}><option value="LOW">Низкий</option><option value="MEDIUM">Средний</option><option value="HIGH">Высокий</option></select></label></div>
        <label>Срок выполнения<input type="date" value={taskForm.dueDate} onChange={e => setTaskForm({...taskForm,dueDate:e.target.value})}/></label>
        <div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setShowTaskForm(false)}>Отмена</button><button className="primary-btn" disabled={busy || !projects.length}>{busy ? 'Сохранение...' : 'Сохранить задачу'}</button></div>
        {!projects.length && <p className="form-hint">Сначала создай проект, чтобы добавить задачу.</p>}
      </form></div>}

      {showProjectForm && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setShowProjectForm(false)}><form className="modal" onSubmit={saveProject}>
        <div className="modal-head"><div><p className="eyebrow">ПРОЕКТ</p><h2>Новый проект</h2></div><button type="button" className="close-btn" onClick={() => setShowProjectForm(false)}><X/></button></div>
        <label>Название<input required maxLength="100" placeholder="Например, Учёба" value={projectForm.title} onChange={e => setProjectForm({...projectForm,title:e.target.value})}/></label>
        <label>Описание<textarea rows="3" maxLength="500" placeholder="О чём этот проект?" value={projectForm.description} onChange={e => setProjectForm({...projectForm,description:e.target.value})}/></label>
        <div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setShowProjectForm(false)}>Отмена</button><button className="primary-btn" disabled={busy}>{busy ? 'Создание...' : 'Создать проект'}</button></div>
      </form></div>}
    </div>
  );
}

export default App;
