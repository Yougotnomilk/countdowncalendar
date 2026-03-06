// Calendar Countdown - Main Application Logic with OAuth

class CalendarCountdown {
    constructor() {
        this.events = [];
        this.updateInterval = null;
        this.accessToken = null;
        this.clientId = localStorage.getItem('googleClientId') || '';
        this.init();
    }

    init() {
        this.setupTabs();
        this.setupEventListeners();
        this.detectTimezone();
        this.checkExistingAuth();
    }

    detectTimezone() {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        document.getElementById('timezone').textContent = timezone || 'Unknown';
    }

    checkExistingAuth() {
        // Check for existing Google auth
        const token = localStorage.getItem('googleAccessToken');
        if (token) {
            this.accessToken = token;
            this.loadGoogleCalendars();
        }
    }

    setupTabs() {
        const tabBtns = document.querySelectorAll('.tab-btn');
        const tabContents = document.querySelectorAll('.tab-content');

        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const tabId = btn.dataset.tab;

                tabBtns.forEach(b => b.classList.remove('active'));
                tabContents.forEach(c => c.classList.remove('active'));

                btn.classList.add('active');
                document.getElementById(`${tabId}-content`).classList.add('active');
            });
        });
    }

    setupEventListeners() {
        // Login buttons
        document.getElementById('google-login-btn').addEventListener('click', () => this.handleGoogleLogin());
        document.getElementById('apple-login-btn').addEventListener('click', () => this.showAppleModal());
        
        // Manual entry
        document.getElementById('manual-btn').addEventListener('click', () => this.showManualSection());
        document.getElementById('back-btn').addEventListener('click', () => this.showLoginSection());
        
        // Load calendar
        document.getElementById('load-calendar').addEventListener('click', () => this.loadCalendar());
        
        // Filter
        document.getElementById('time-filter').addEventListener('change', (e) => this.filterEvents(e.target.value));
        
        // File upload
        document.getElementById('ical-file').addEventListener('change', (e) => this.handleFileUpload(e));
        
        // Logout
        document.getElementById('logout-btn').addEventListener('click', () => this.logout());
        
        // Apple modal
        document.getElementById('close-apple-modal').addEventListener('click', () => this.hideAppleModal());
        document.getElementById('apple-ical-url').addEventListener('change', (e) => this.loadAppleCalendarFromUrl(e.target.value));
        
        // Apple file drop
        const dropArea = document.getElementById('apple-file-drop');
        dropArea.addEventListener('click', () => document.getElementById('apple-ical-file').click());
        dropArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropArea.style.borderColor = 'var(--primary)';
        });
        dropArea.addEventListener('dragleave', () => {
            dropArea.style.borderColor = 'var(--border)';
        });
        dropArea.addEventListener('drop', (e) => {
            e.preventDefault();
            dropArea.style.borderColor = 'var(--border)';
            const file = e.dataTransfer.files[0];
            if (file && file.name.endsWith('.ics')) {
                this.handleAppleFileUpload(file);
            }
        });
        document.getElementById('apple-ical-file').addEventListener('change', (e) => {
            if (e.target.files[0]) {
                this.handleAppleFileUpload(e.target.files[0]);
            }
        });

        // Config modal
        document.getElementById('save-config').addEventListener('click', () => this.saveClientConfig());
        document.getElementById('skip-config').addEventListener('click', () => this.hideConfigModal());
    }

    handleGoogleLogin() {
        if (!this.clientId) {
            // Show config modal to get Client ID
            document.getElementById('config-modal').style.display = 'flex';
            return;
        }
        
        // Use Google Identity Services
        this.initGoogleOAuth();
    }

    initGoogleOAuth() {
        // Initialize Google Identity Services
        if (typeof google !== 'undefined' && google.accounts) {
            google.accounts.oauth2.initTokenClient({
                client_id: this.clientId,
                scope: 'https://www.googleapis.com/auth/calendar.readonly',
                callback: (response) => {
                    if (response.access_token) {
                        this.accessToken = response.access_token;
                        localStorage.setItem('googleAccessToken', response.access_token);
                        this.loadGoogleCalendars();
                    }
                },
                error_callback: (error) => {
                    console.error('OAuth error:', error);
                    alert('Failed to sign in. Please check your Client ID.');
                }
            }).requestAccessToken();
        } else {
            // Fallback: try to use the button's direct link
            const redirectUri = encodeURIComponent(window.location.origin + window.location.pathname);
            const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${this.clientId}&redirect_uri=${redirectUri}&response_type=token&scope=https://www.googleapis.com/auth/calendar.readonly`;
            window.location.href = authUrl;
        }
    }

    // Check for OAuth redirect
    checkOAuthRedirect() {
        const hash = window.location.hash;
        if (hash && hash.includes('access_token')) {
            const params = new URLSearchParams(hash.substring(1));
            const accessToken = params.get('access_token');
            const expiresIn = params.get('expires_in');
            
            if (accessToken) {
                this.accessToken = accessToken;
                localStorage.setItem('googleAccessToken', accessToken);
                
                // Clear hash
                window.history.replaceState(null, null, ' ');
                
                this.loadGoogleCalendars();
            }
        }
    }

    async loadGoogleCalendars() {
        const eventsList = document.getElementById('events-list');
        eventsList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
        
        try {
            // First get user's calendars
            const calendarsResponse = await fetch(
                'https://www.googleapis.com/calendar/v3/users/me/calendarList',
                {
                    headers: { 'Authorization': `Bearer ${this.accessToken}` }
                }
            );
            
            if (!calendarsResponse.ok) {
                throw new Error('Failed to fetch calendars');
            }
            
            const calendarsData = await calendarsResponse.json();
            const calendars = calendarsData.items || [];
            
            // Fetch events from all calendars
            const now = new Date();
            const timeMin = now.toISOString();
            const timeMax = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
            
            const allEvents = [];
            
            for (const calendar of calendars.slice(0, 10)) { // Limit to 10 calendars
                try {
                    const response = await fetch(
                        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime&maxResults=50`,
                        {
                            headers: { 'Authorization': `Bearer ${this.accessToken}` }
                        }
                    );
                    
                    if (response.ok) {
                        const data = await response.json();
                        if (data.items) {
                            allEvents.push(...data.items.map(item => ({
                                ...item,
                                calendarId: calendar.id,
                                calendarName: calendar.summary
                            })));
                        }
                    }
                } catch (e) {
                    console.warn(`Failed to fetch calendar: ${calendar.summary}`);
                }
            }
            
            if (allEvents.length === 0) {
                throw new Error('No upcoming events found in your calendars');
            }
            
            // Process and sort events
            this.events = allEvents
                .map(item => ({
                    id: item.id,
                    title: item.summary || 'Untitled Event',
                    start: new Date(item.start.dateTime || item.start.date),
                    end: new Date(item.end.dateTime || item.end.date),
                    location: item.location,
                    calendarName: item.calendarName
                }))
                .filter(event => event.start > new Date())
                .sort((a, b) => a.start - b.start);
            
            // Show calendar name
            document.getElementById('calendar-name').textContent = 'Google Calendar';
            
            // Show logout button
            document.getElementById('logout-btn').style.display = 'flex';
            
            this.displayEvents();
            
        } catch (error) {
            eventsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
            this.logout();
        }
    }

    showAppleModal() {
        document.getElementById('apple-modal').style.display = 'flex';
    }

    hideAppleModal() {
        document.getElementById('apple-modal').style.display = 'none';
    }

    async loadAppleCalendarFromUrl(url) {
        if (!url) return;
        
        const eventsList = document.getElementById('events-list');
        eventsList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
        
        this.hideAppleModal();
        
        try {
            let fetchUrl = url;
            if (url.startsWith('webcal://')) {
                fetchUrl = 'https:' + url.slice(9);
            }
            
            const response = await fetch(fetchUrl);
            if (!response.ok) {
                throw new Error('Failed to fetch calendar');
            }
            
            const icalData = await response.text();
            this.parseICal(icalData);
            
        } catch (error) {
            eventsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        }
    }

    handleAppleFileUpload(file) {
        const eventsList = document.getElementById('events-list');
        eventsList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
        
        this.hideAppleModal();
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                this.parseICal(e.target.result);
            } catch (error) {
                eventsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
            }
        };
        reader.onerror = () => {
            eventsList.innerHTML = '<div class="error-message">Failed to read the file</div>';
        };
        reader.readAsText(file);
    }

    showManualSection() {
        document.getElementById('login-section').style.display = 'none';
        document.getElementById('manual-section').style.display = 'block';
    }

    showLoginSection() {
        document.getElementById('manual-section').style.display = 'none';
        document.getElementById('login-section').style.display = 'block';
    }

    showConfigModal() {
        document.getElementById('config-modal').style.display = 'flex';
    }

    hideConfigModal() {
        document.getElementById('config-modal').style.display = 'none';
    }

    saveClientConfig() {
        const clientId = document.getElementById('client-id').value.trim();
        if (!clientId) {
            alert('Please enter a Client ID');
            return;
        }
        
        this.clientId = clientId;
        localStorage.setItem('googleClientId', clientId);
        this.hideConfigModal();
        
        // Try login again
        this.handleGoogleLogin();
    }

    logout() {
        this.accessToken = null;
        localStorage.removeItem('googleAccessToken');
        document.getElementById('logout-btn').style.display = 'none';
        document.getElementById('calendar-name').textContent = '';
        
        // Show empty state
        document.getElementById('events-list').innerHTML = `
            <div class="empty-state">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <p>Sign in above to automatically load your calendars</p>
            </div>
        `;
    }

    async loadCalendar() {
        const activeTab = document.querySelector('.tab-btn.active').dataset.tab;
        const eventsList = document.getElementById('events-list');

        eventsList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

        try {
            if (activeTab === 'google') {
                await this.loadGoogleCalendarManual();
            } else {
                await this.loadICalCalendar();
            }
        } catch (error) {
            eventsList.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        }
    }

    async loadGoogleCalendarManual() {
        const calendarId = document.getElementById('google-calendar-id').value.trim();
        const apiKey = document.getElementById('google-api-key').value.trim();

        if (!calendarId) {
            throw new Error('Please enter a Google Calendar ID');
        }

        if (!apiKey) {
            throw new Error('Please enter a Google API Key');
        }

        const now = new Date();
        const timeMin = now.toISOString();
        const timeMax = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();

        const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?key=${apiKey}&timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime`;

        const response = await fetch(url);
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error?.message || 'Failed to fetch calendar');
        }

        const data = await response.json();
        
        if (!data.items || data.items.length === 0) {
            throw new Error('No upcoming events found in this calendar');
        }

        this.events = data.items
            .map(item => ({
                id: item.id,
                title: item.summary || 'Untitled Event',
                start: new Date(item.start.dateTime || item.start.date),
                end: new Date(item.end.dateTime || item.end.date),
                location: item.location
            }))
            .filter(event => event.start > new Date())
            .sort((a, b) => a.start - b.start);

        document.getElementById('calendar-name').textContent = calendarId;
        this.displayEvents();
    }

    async loadICalCalendar() {
        const icalUrl = document.getElementById('ical-url').value.trim();

        if (!icalUrl) {
            throw new Error('Please enter a calendar URL or upload a file');
        }

        let url = icalUrl;
        if (icalUrl.startsWith('webcal://')) {
            url = 'https:' + icalUrl.slice(9);
        }

        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error('Failed to fetch calendar. Make sure the URL is correct and public.');
        }

        const icalData = await response.text();
        this.parseICal(icalData);
    }

    handleFileUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            this.parseICal(e.target.result);
        };
        reader.onerror = () => {
            document.getElementById('events-list').innerHTML = 
                '<div class="error-message">Failed to read the uploaded file</div>';
        };
        reader.readAsText(file);
    }

    parseICal(icalData) {
        const events = [];
        const lines = icalData.split(/\r\n|\n|\r/);
        
        let inEvent = false;
        let currentEvent = {};
        
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            
            if (line.startsWith('BEGIN:VEVENT')) {
                inEvent = true;
                currentEvent = {};
            } else if (line.startsWith('END:VEVENT')) {
                if (currentEvent.dtstart) {
                    events.push({
                        id: Date.now() + Math.random(),
                        title: currentEvent.summary || 'Untitled Event',
                        start: currentEvent.dtstart,
                        end: currentEvent.dtend || currentEvent.dtstart,
                        location: currentEvent.location
                    });
                }
                inEvent = false;
            } else if (inEvent) {
                if (line.startsWith('SUMMARY:')) {
                    currentEvent.summary = this.unescapeICal(line.slice(8));
                } else if (line.startsWith('DTSTART')) {
                    const match = line.match(/DTSTART(?:;.*)?:(.*)/);
                    if (match) {
                        currentEvent.dtstart = this.parseICalDate(match[1]);
                    }
                } else if (line.startsWith('DTEND')) {
                    const match = line.match(/DTEND(?:;.*)?:(.*)/);
                    if (match) {
                        currentEvent.dtend = this.parseICalDate(match[1]);
                    }
                } else if (line.startsWith('LOCATION:')) {
                    currentEvent.location = this.unescapeICal(line.slice(9));
                }
            }
        }

        if (events.length === 0) {
            throw new Error('No upcoming events found in the calendar');
        }

        this.events = events
            .filter(event => event.start > new Date())
            .sort((a, b) => a.start - b.start);

        this.displayEvents();
    }

    parseICalDate(dateStr) {
        if (dateStr.includes('T')) {
            const year = parseInt(dateStr.slice(0, 4));
            const month = parseInt(dateStr.slice(4, 6)) - 1;
            const day = parseInt(dateStr.slice(6, 8));
            const hour = parseInt(dateStr.slice(9, 11)) || 0;
            const minute = parseInt(dateStr.slice(11, 13)) || 0;
            const second = parseInt(dateStr.slice(13, 15)) || 0;
            
            if (dateStr.endsWith('Z')) {
                return new Date(Date.UTC(year, month, day, hour, minute, second));
            }
            return new Date(year, month, day, hour, minute, second);
        } else {
            const year = parseInt(dateStr.slice(0, 4));
            const month = parseInt(dateStr.slice(4, 6)) - 1;
            const day = parseInt(dateStr.slice(6, 8));
            return new Date(year, month, day, 0, 0, 0);
        }
    }

    unescapeICal(str) {
        return str
            .replace(/\\n/g, '\n')
            .replace(/\\,/g, ',')
            .replace(/\\;/g, ';')
            .replace(/\\\\/g, '\\');
    }

    displayEvents(filter = 'all') {
        const eventsList = document.getElementById('events-list');
        
        if (this.events.length === 0) {
            eventsList.innerHTML = `
                <div class="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                        <line x1="16" y1="2" x2="16" y2="6"/>
                        <line x1="8" y1="2" x2="8" y2="6"/>
                        <line x1="3" y1="10" x2="21" y2="10"/>
                    </svg>
                    <p>No upcoming events found</p>
                </div>
            `;
            return;
        }

        let filteredEvents = this.events;
        
        if (filter === 'week') {
            const now = new Date();
            const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
            filteredEvents = this.events.filter(e => e.start <= weekFromNow);
        } else if (filter === 'month') {
            const now = new Date();
            const monthFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
            filteredEvents = this.events.filter(e => e.start <= monthFromNow);
        }

        if (filteredEvents.length === 0) {
            eventsList.innerHTML = `
                <div class="empty-state">
                    <p>No events in the selected time period</p>
                </div>
            `;
            return;
        }

        eventsList.innerHTML = filteredEvents.map(event => this.createEventCard(event)).join('');
        
        this.startCountdownUpdates();
    }

    createEventCard(event) {
        const now = new Date();
        const timeUntil = event.start - now;
        const countdown = this.formatCountdown(timeUntil);
        const countdownClass = this.getCountdownClass(timeUntil);
        
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const month = monthNames[event.start.getMonth()];
        const day = event.start.getDate();
        
        const timeStr = this.formatEventTime(event);

        return `
            <div class="event-card" data-event-id="${event.id}">
                <div class="event-date">
                    <span class="event-month">${month}</span>
                    <span class="event-day">${day}</span>
                </div>
                <div class="event-info">
                    <h3 class="event-title">${this.escapeHtml(event.title)}</h3>
                    <div class="event-time">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>
                        </svg>
                        ${timeStr}
                    </div>
                </div>
                <div class="event-countdown">
                    <div class="countdown-value ${countdownClass}">${countdown.value}</div>
                    <div class="countdown-label">${countdown.label}</div>
                </div>
            </div>
        `;
    }

    formatEventTime(event) {
        const options = { 
            weekday: 'short', 
            month: 'short', 
            day: 'numeric',
            hour: 'numeric', 
            minute: '2-digit'
        };
        return event.start.toLocaleDateString('en-US', options);
    }

    formatCountdown(milliseconds) {
        if (milliseconds < 0) {
            return { value: 'Now', label: 'Event started' };
        }

        const seconds = Math.floor(milliseconds / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        const weeks = Math.floor(days / 7);
        const months = Math.floor(days / 30);

        if (months > 0) {
            return { value: `${months}`, label: months === 1 ? 'month' : 'months' };
        } else if (weeks > 0) {
            return { value: `${weeks}`, label: weeks === 1 ? 'week' : 'weeks' };
        } else if (days > 0) {
            return { value: `${days}`, label: days === 1 ? 'day' : 'days' };
        } else if (hours > 0) {
            return { value: `${hours}:${String(Math.floor((milliseconds % (1000 * 60 * 60)) / (1000 * 60))).padStart(2, '0')}`, label: 'hours' };
        } else if (minutes > 0) {
            return { value: `${minutes}`, label: minutes === 1 ? 'minute' : 'minutes' };
        } else {
            return { value: `${seconds}`, label: seconds === 1 ? 'second' : 'seconds' };
        }
    }

    getCountdownClass(milliseconds) {
        const hours = milliseconds / (1000 * 60 * 60);
        
        if (hours < 24) return 'countdown-soon';
        if (hours < 168) return 'countdown-this-week';
        return 'countdown-later';
    }

    filterEvents(filter) {
        this.displayEvents(filter);
    }

    startCountdownUpdates() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }

        this.updateInterval = setInterval(() => {
            const soonEvents = document.querySelectorAll('.countdown-this-week, .countdown-soon');
            soonEvents.forEach(el => {
                const card = el.closest('.event-card');
                const eventId = card.dataset.eventId;
                const event = this.events.find(e => e.id == eventId);
                
                if (event) {
                    const now = new Date();
                    const timeUntil = event.start - now;
                    const countdown = this.formatCountdown(timeUntil);
                    const countdownClass = this.getCountdownClass(timeUntil);
                    
                    el.textContent = countdown.value;
                    el.className = `countdown-value ${countdownClass}`;
                    
                    const labelEl = card.querySelector('.countdown-label');
                    labelEl.textContent = countdown.label;
                }
            });
        }, 1000);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const app = new CalendarCountdown();
    
    // Check for OAuth redirect on page load
    app.checkOAuthRedirect();
});
