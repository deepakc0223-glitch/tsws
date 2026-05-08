import React, { useState, useEffect, useMemo, useCallback, useRef, memo } from 'react'
import { listenToCheckins, updateCheckin, createCheckin, deleteCheckin } from '../../firebase/firestore'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

// ── Debounced inline input (saves on blur / Enter) ──
const DebouncedInput = memo(function DebouncedInput({ initialValue, onSave, placeholder, style: extra }) {
  const [value, setValue] = useState(initialValue)
  const last = useRef(initialValue)
  useEffect(() => {
    if (initialValue !== last.current) { setValue(initialValue); last.current = initialValue }
  }, [initialValue])
  const save = useCallback(() => {
    if (value !== last.current) { last.current = value; onSave(value) }
  }, [value, onSave])
  return (
    <input
      value={value}
      placeholder={placeholder}
      onChange={e => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      style={{ ...inputStyle, ...extra }}
    />
  )
})

// ── Memoized row component ──
const CheckinRow = memo(function CheckinRow({
  item, onUpdate, onDelete,
  editingNameId, editNameValue,
  onEditNameStart, onEditNameChange, onEditNameSave, onEditNameCancel
}) {
  return (
    <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
      {/* Participant Name (click to edit) */}
      <td style={tdStyle}>
        {editingNameId === item.id ? (
          <input
            style={inputStyle}
            autoFocus
            value={editNameValue}
            onChange={e => onEditNameChange(e.target.value)}
            onBlur={() => onEditNameSave(item.id)}
            onKeyDown={e => {
              if (e.key === 'Enter') onEditNameSave(item.id)
              if (e.key === 'Escape') onEditNameCancel()
            }}
          />
        ) : (
          <span
            onClick={() => onEditNameStart(item.id, item.participantName || '')}
            style={{ cursor: 'pointer', fontWeight: 600, color: '#1e293b' }}
            title="Click to edit"
          >
            {item.participantName || 'Unset'}
          </span>
        )}
      </td>

      {/* Team Name (inline editable) */}
      <td style={tdStyle}>
        <DebouncedInput
          initialValue={item.teamName || ''}
          onSave={val => onUpdate(item.id, { teamName: val })}
          placeholder="Team name"
        />
      </td>

      {/* Phone (inline editable) */}
      <td style={tdStyle}>
        <DebouncedInput
          initialValue={item.phone || ''}
          onSave={val => onUpdate(item.id, { phone: val })}
          placeholder="Phone"
        />
      </td>

      {/* Check-in Status */}
      <td style={tdStyle}>
        <select
          value={item.checkinStatus || 'Not Checked-in'}
          onChange={e => onUpdate(item.id, { checkinStatus: e.target.value })}
          style={selectStyle(item.checkinStatus === 'Checked-in')}
        >
          <option value="Not Checked-in">Not Checked-in</option>
          <option value="Checked-in">Checked-in</option>
        </select>
      </td>

      {/* Kits Status */}
      <td style={tdStyle}>
        <select
          value={item.kitsStatus || 'Not Received'}
          onChange={e => onUpdate(item.id, { kitsStatus: e.target.value })}
          style={selectStyle(item.kitsStatus === 'Received')}
        >
          <option value="Not Received">Not Received</option>
          <option value="Received">Received</option>
        </select>
      </td>

      {/* Stay Status */}
      <td style={tdStyle}>
        <select
          value={item.stayStatus || 'Off-campus'}
          onChange={e => onUpdate(item.id, { stayStatus: e.target.value })}
          style={selectStyle(item.stayStatus === 'In-campus')}
        >
          <option value="Off-campus">Off-campus</option>
          <option value="In-campus">In-campus</option>
        </select>
      </td>

      {/* Inspirian Status */}
      <td style={tdStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <select
            value={item.inspirianStatus || ''}
            onChange={e => onUpdate(item.id, { inspirianStatus: e.target.value })}
            style={selectStyle(item.inspirianStatus === 'Yes')}
          >
            <option value="">—</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
          </select>
          {item.inspirianStatus === 'No' && (
            <DebouncedInput
              initialValue={item.inspirianNote || ''}
              onSave={val => onUpdate(item.id, { inspirianNote: val })}
              placeholder="Info/Details"
            />
          )}
        </div>
      </td>

      {/* Actions */}
      <td style={tdStyle}>
        <button
          onClick={() => { if (confirm('Delete this entry?')) onDelete(item.id) }}
          style={{
            padding: '5px 12px',
            background: '#fef2f2',
            color: '#ef4444',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          Delete
        </button>
      </td>
    </tr>
  )
})

// ── Main Component ──
export default function ManageCheckins({ showToast }) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)

  // Inline name editing
  const [editingNameId, setEditingNameId] = useState(null)
  const [editNameValue, setEditNameValue] = useState('')

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTeam, setFilterTeam] = useState('All')
  const [filterCheckin, setFilterCheckin] = useState('All')
  const [filterKits, setFilterKits] = useState('All')
  const [filterStay, setFilterStay] = useState('All')
  const [filterInspirian, setFilterInspirian] = useState('All')

  // Create new entry
  const [isCreating, setIsCreating] = useState(false)
  const [newItem, setNewItem] = useState({
    participantName: '',
    teamName: '',
    phone: '',
    checkinStatus: 'Not Checked-in',
    kitsStatus: 'Not Received',
    stayStatus: 'Off-campus',
    inspirianStatus: '',
    inspirianNote: ''
  })

  // ── Real-time Firestore listener ──
  useEffect(() => {
    const unsub = listenToCheckins(snap => {
      setData(snap)
      setLoading(false)
    })
    return () => unsub()
  }, [])

  // ── Derived: unique team names ──
  const teamNames = useMemo(() => {
    const names = [...new Set(data.map(d => d.teamName).filter(Boolean))].sort()
    return names
  }, [data])

  // ── Derived: filtered + sorted data ──
  const filteredData = useMemo(() => {
    let result = data.slice()

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(item =>
        (item.participantName || '').toLowerCase().includes(q) ||
        (item.teamName || '').toLowerCase().includes(q) ||
        (item.phone || '').toLowerCase().includes(q)
      )
    }

    // Filters
    if (filterTeam !== 'All') result = result.filter(i => i.teamName === filterTeam)
    if (filterCheckin !== 'All') result = result.filter(i => (i.checkinStatus || 'Not Checked-in') === filterCheckin)
    if (filterKits !== 'All') result = result.filter(i => (i.kitsStatus || 'Not Received') === filterKits)
    if (filterStay !== 'All') result = result.filter(i => (i.stayStatus || 'Off-campus') === filterStay)
    if (filterInspirian !== 'All') {
      if (filterInspirian === 'Yes') result = result.filter(i => i.inspirianStatus === 'Yes')
      else result = result.filter(i => i.inspirianStatus !== 'Yes')
    }

    // Sort alphabetically by name
    result.sort((a, b) => (a.participantName || '').localeCompare(b.participantName || ''))
    return result
  }, [data, searchQuery, filterTeam, filterCheckin, filterKits, filterStay, filterInspirian])

  const hasActiveFilters = searchQuery || filterTeam !== 'All' || filterCheckin !== 'All' || filterKits !== 'All' || filterStay !== 'All' || filterInspirian !== 'All'

  const clearFilters = useCallback(() => {
    setSearchQuery('')
    setFilterTeam('All')
    setFilterCheckin('All')
    setFilterKits('All')
    setFilterStay('All')
    setFilterInspirian('All')
  }, [])

  // ── Grouped by team ──
  const groupedByTeam = useMemo(() => {
    if (filterTeam !== 'All') return null // no grouping when filtering a single team
    const groups = {}
    filteredData.forEach(item => {
      const team = item.teamName || 'Unassigned'
      if (!groups[team]) groups[team] = []
      groups[team].push(item)
    })
    const sorted = Object.entries(groups)
      .map(([team, items]) => ({ team, items }))
      .sort((a, b) => a.team.localeCompare(b.team))
    return sorted.length > 0 ? sorted : null
  }, [filteredData, filterTeam])

  // ── CRUD handlers ──
  const handleUpdate = useCallback(async (id, updates) => {
    try {
      await updateCheckin(id, updates)
    } catch (e) {
      showToast && showToast('Update failed')
    }
  }, [showToast])

  const handleDelete = useCallback(async (id) => {
    try {
      await deleteCheckin(id)
      showToast && showToast('Deleted')
    } catch (e) {
      showToast && showToast('Delete failed')
    }
  }, [showToast])

  const handleCreate = useCallback(async () => {
    if (!newItem.participantName.trim()) {
      showToast && showToast('Participant name is required')
      return
    }
    try {
      await createCheckin({ ...newItem })
      setNewItem({
        participantName: '',
        teamName: '',
        phone: '',
        checkinStatus: 'Not Checked-in',
        kitsStatus: 'Not Received',
        stayStatus: 'Off-campus',
        inspirianStatus: '',
        inspirianNote: ''
      })
      setIsCreating(false)
      showToast && showToast('Entry created')
    } catch (e) {
      showToast && showToast('Create failed')
    }
  }, [newItem, showToast])

  // ── Inline name editing ──
  const handleEditNameStart = useCallback((id, name) => {
    setEditingNameId(id)
    setEditNameValue(name)
  }, [])

  const handleEditNameChange = useCallback(v => setEditNameValue(v), [])

  const handleSaveName = useCallback(async (id) => {
    if (!editNameValue.trim()) {
      setEditingNameId(null)
      return
    }
    try {
      await updateCheckin(id, { participantName: editNameValue })
    } catch (e) {
      showToast && showToast('Save failed')
    }
    setEditingNameId(null)
  }, [editNameValue, showToast])

  const handleEditNameCancel = useCallback(() => setEditingNameId(null), [])

  // ── PDF export ──
  const handleDownloadPDF = useCallback(() => {
    const doc = new jsPDF()
    autoTable(doc, {
      head: [['Name', 'Team', 'Phone', 'Checkin', 'Kits', 'Stay', 'Inspirian']],
      body: filteredData.map(i => [
        i.participantName || '',
        i.teamName || '',
        i.phone || '',
        i.checkinStatus || '',
        i.kitsStatus || '',
        i.stayStatus || '',
        i.inspirianStatus === 'No' ? `No (${i.inspirianNote || ''})` : (i.inspirianStatus || '')
      ])
    })
    doc.save('checkins.pdf')
    showToast && showToast('PDF saved')
  }, [filteredData, showToast])

  // ── Render a row via the memoized component ──
  const renderRow = useCallback((item) => (
    <CheckinRow
      key={item.id}
      item={item}
      onUpdate={handleUpdate}
      onDelete={handleDelete}
      editingNameId={editingNameId}
      editNameValue={editNameValue}
      onEditNameStart={handleEditNameStart}
      onEditNameChange={handleEditNameChange}
      onEditNameSave={handleSaveName}
      onEditNameCancel={handleEditNameCancel}
    />
  ), [handleUpdate, handleDelete, editingNameId, editNameValue, handleEditNameStart, handleEditNameChange, handleSaveName, handleEditNameCancel])

  if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>Loading logistics sheet...</div>

  return (
    <div style={{ padding: '0 clamp(16px, 4vw, 32px)', paddingBottom: '32px' }}>
      {/* ── Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#111827', margin: 0 }}>
          Independent Logistics Sheet ({data.length})
        </h2>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button
            onClick={handleDownloadPDF}
            style={{
              padding: '10px 16px',
              background: 'white',
              color: '#1dbb54',
              border: '2px solid #1dbb54',
              borderRadius: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            Download PDF
          </button>
          <button
            onClick={() => setIsCreating(!isCreating)}
            style={{
              padding: '10px 20px',
              background: '#1dbb54',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.2s',
              boxShadow: '0 4px 12px rgba(29, 187, 84, 0.2)'
            }}
          >
            {isCreating ? 'Cancel' : '+ Create New Entry'}
          </button>
        </div>
      </div>

      {/* ── Filter & Search Bar ── */}
      <div style={{
        background: 'white',
        padding: '16px 20px',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        marginBottom: '20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
      }}>
        {/* Row 1: Search + Result count */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 280px', minWidth: '200px' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              placeholder="Search by name, team, or phone..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                ...inputStyle,
                paddingLeft: '36px',
                padding: '10px 12px 10px 36px',
                fontSize: '14px',
                borderRadius: '10px',
                background: '#f8fafc'
              }}
            />
          </div>
          <div style={{
            padding: '8px 14px',
            background: hasActiveFilters ? '#eff6ff' : '#f8fafc',
            border: `1px solid ${hasActiveFilters ? '#bfdbfe' : '#e2e8f0'}`,
            borderRadius: '10px',
            fontSize: '13px',
            fontWeight: 600,
            color: hasActiveFilters ? '#2563eb' : '#64748b',
            whiteSpace: 'nowrap',
            transition: 'all 0.2s'
          }}>
            Showing {filteredData.length} of {data.length}
          </div>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              style={{
                padding: '8px 14px',
                background: '#fef2f2',
                color: '#ef4444',
                border: '1px solid #fecaca',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'all 0.2s'
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
              Clear Filters
            </button>
          )}
        </div>

        {/* Row 2: Filter dropdowns */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px', minWidth: '140px' }}>
            <label style={filterLabelStyle}>Team</label>
            <select
              value={filterTeam}
              onChange={e => setFilterTeam(e.target.value)}
              style={filterSelectStyle(filterTeam !== 'All')}
            >
              <option value="All">All Teams</option>
              {teamNames.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
            <label style={filterLabelStyle}>Check-in</label>
            <select
              value={filterCheckin}
              onChange={e => setFilterCheckin(e.target.value)}
              style={filterSelectStyle(filterCheckin !== 'All')}
            >
              <option value="All">All</option>
              <option value="Checked-in">Checked-in</option>
              <option value="Not Checked-in">Not Checked-in</option>
            </select>
          </div>
          <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
            <label style={filterLabelStyle}>Kits</label>
            <select
              value={filterKits}
              onChange={e => setFilterKits(e.target.value)}
              style={filterSelectStyle(filterKits !== 'All')}
            >
              <option value="All">All</option>
              <option value="Received">Received</option>
              <option value="Not Received">Not Received</option>
            </select>
          </div>
          <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
            <label style={filterLabelStyle}>Stay</label>
            <select
              value={filterStay}
              onChange={e => setFilterStay(e.target.value)}
              style={filterSelectStyle(filterStay !== 'All')}
            >
              <option value="All">All</option>
              <option value="In-campus">In-campus</option>
              <option value="Off-campus">Off-campus</option>
            </select>
          </div>
          <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
            <label style={filterLabelStyle}>Inspirian</label>
            <select
              value={filterInspirian}
              onChange={e => setFilterInspirian(e.target.value)}
              style={filterSelectStyle(filterInspirian !== 'All')}
            >
              <option value="All">All</option>
              <option value="Yes">Yes</option>
              <option value="No">No / Blank</option>
            </select>
          </div>
        </div>
      </div>

      {/* ── Create new entry form ── */}
      {isCreating && (
        <div style={{
          background: 'white',
          padding: '24px',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          marginBottom: '24px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '16px',
          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)'
        }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Participant Name *</label>
            <input
              style={inputStyle}
              value={newItem.participantName}
              onChange={e => setNewItem({ ...newItem, participantName: e.target.value })}
              placeholder="Participant Name"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Team Name</label>
            <input
              style={inputStyle}
              value={newItem.teamName}
              onChange={e => setNewItem({ ...newItem, teamName: e.target.value })}
              placeholder="Team Name"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Phone No.</label>
            <input
              style={inputStyle}
              value={newItem.phone}
              onChange={e => setNewItem({ ...newItem, phone: e.target.value })}
              placeholder="Phone Number"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Check-in</label>
            <select
              style={{ ...inputStyle, cursor: 'pointer' }}
              value={newItem.checkinStatus}
              onChange={e => setNewItem({ ...newItem, checkinStatus: e.target.value })}
            >
              <option value="Not Checked-in">Not Checked-in</option>
              <option value="Checked-in">Checked-in</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Inspirian</label>
            <select
              style={{ ...inputStyle, cursor: 'pointer' }}
              value={newItem.inspirianStatus}
              onChange={e => setNewItem({ ...newItem, inspirianStatus: e.target.value, inspirianNote: e.target.value !== 'No' ? '' : newItem.inspirianNote })}
            >
              <option value="">—</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
            {newItem.inspirianStatus === 'No' && (
              <input
                style={{ ...inputStyle, marginTop: '6px' }}
                value={newItem.inspirianNote || ''}
                onChange={e => setNewItem({ ...newItem, inspirianNote: e.target.value })}
                placeholder="From where?"
              />
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              onClick={handleCreate}
              style={{
                width: '100%',
                padding: '10px',
                background: '#1dbb54',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Confirm Entry
            </button>
          </div>
        </div>
      )}

      {/* ── Data table ── */}
      <div style={{
        background: 'white',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)'
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <tr>
                <th style={thStyle}>Participant Name</th>
                <th style={thStyle}>Team Name</th>
                <th style={thStyle}>Phone No.</th>
                <th style={thStyle}>Check-in</th>
                <th style={thStyle}>Kits</th>
                <th style={thStyle}>Stay</th>
                <th style={thStyle}>Inspirian</th>
                <th style={{ ...thStyle, width: '80px' }}>Actions</th>
              </tr>
            </thead>
            <tbody style={{ fontSize: '14px' }}>
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: '40px 24px', textAlign: 'center', color: '#64748b' }}>
                    {data.length === 0 ? (
                      <>Independent sheet is empty. Click "+ Create New Entry" above.</>
                    ) : (
                      <div>
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '8px' }}>
                          <circle cx="11" cy="11" r="8"></circle>
                          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                        </svg>
                        <p style={{ margin: 0, fontWeight: 600, color: '#94a3b8' }}>No results match your filters</p>
                        <button
                          onClick={clearFilters}
                          style={{
                            marginTop: '8px',
                            padding: '6px 16px',
                            background: 'none',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            color: '#2563eb',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Clear all filters
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : groupedByTeam ? (
                groupedByTeam.map(group => (
                  <React.Fragment key={group.team}>
                    <tr>
                      <td colSpan="8" style={{
                        padding: '10px 20px',
                        background: '#f0fdf4',
                        borderBottom: '1px solid #dcfce7',
                        borderTop: '1px solid #dcfce7'
                      }}>
                        <span style={{
                          fontSize: '12px',
                          fontWeight: 800,
                          color: '#16a34a',
                          textTransform: 'uppercase',
                          letterSpacing: '0.8px'
                        }}>
                          {group.team}
                        </span>
                        <span style={{
                          marginLeft: '8px',
                          fontSize: '12px',
                          fontWeight: 600,
                          color: '#86efac'
                        }}>
                          ({group.items.length} {group.items.length === 1 ? 'member' : 'members'})
                        </span>
                      </td>
                    </tr>
                    {group.items.map(renderRow)}
                  </React.Fragment>
                ))
              ) : (
                filteredData.map(renderRow)
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Styles ──

const thStyle = {
  padding: '16px 20px',
  fontSize: '12px',
  fontWeight: 700,
  color: '#64748b',
  textTransform: 'uppercase',
  letterSpacing: '0.5px'
}

const tdStyle = {
  padding: '12px 20px'
}

const inputStyle = {
  padding: '6px 10px',
  borderRadius: '6px',
  border: '1px solid #e2e8f0',
  fontSize: '13px',
  width: '100%',
  outline: 'none',
  transition: 'border-color 0.2s',
  boxSizing: 'border-box'
}

const selectStyle = (isActive) => ({
  padding: '6px 10px',
  borderRadius: '6px',
  border: `1px solid ${isActive ? '#dcfce7' : '#e2e8f0'}`,
  fontSize: '13px',
  background: isActive ? '#f0fdf4' : '#fff',
  color: isActive ? '#16a34a' : '#1e293b',
  fontWeight: isActive ? 700 : 400,
  cursor: 'pointer'
})

const filterLabelStyle = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 700,
  color: '#64748b',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  marginBottom: '4px'
}

const filterSelectStyle = (isActive) => ({
  padding: '8px 10px',
  borderRadius: '8px',
  border: `1px solid ${isActive ? '#93c5fd' : '#e2e8f0'}`,
  fontSize: '13px',
  width: '100%',
  outline: 'none',
  background: isActive ? '#eff6ff' : '#f8fafc',
  color: isActive ? '#2563eb' : '#1e293b',
  fontWeight: isActive ? 600 : 400,
  cursor: 'pointer',
  transition: 'all 0.2s'
})
