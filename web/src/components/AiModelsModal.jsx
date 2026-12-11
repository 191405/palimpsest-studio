import React, { useState, useEffect } from 'react';
import { X, Cpu, RefreshCw, CheckCircle2, KeyRound } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';

const ONLINE_MODEL_PRESETS = [
  { label: 'Gemma 3 27B (Free · OpenRouter)', providerId: 'openrouter', model: 'google/gemma-3-27b-it:free' },
  { label: 'Llama 3.3 70B (Free · Groq)', providerId: 'groq', model: 'llama-3.3-70b-versatile' },
  { label: 'Llama 3.3 70B (Free · OpenRouter)', providerId: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  { label: 'Gemini 2.5 Flash (Free · Google AI)', providerId: 'gemini', model: 'gemini-2.5-flash' },
  { label: 'GPT-4o Mini (OpenAI)', providerId: 'openai', model: 'gpt-4o-mini' }
];

export default function AiModelsModal() {
  const { aiModalOpen, setAiModalOpen, provider, aiKeys, refreshMe, notify } = useStudio();
  const [saving, setSaving] = useState(false);
  const [localModels, setLocalModels] = useState([]);
  const [discovering, setDiscovering] = useState(false);

  const [enableLocal, setEnableLocal] = useState(false);
  const [localUrl, setLocalUrl] = useState('http://127.0.0.1:11434');
  const [localModel, setLocalModel] = useState('qwen3.5:4b');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteModel, setRemoteModel] = useState('meta-llama/Llama-3.3-70B-Instruct-Turbo');
  const [remoteKey, setRemoteKey] = useState('');
  const [cloudKeys, setCloudKeys] = useState({});
  const [cloudModels, setCloudModels] = useState({});

  useEffect(() => {
    if (!aiModalOpen || !aiKeys) return;
    const loc = aiKeys.find((k) => k.id === 'local_llama');
    if (loc) {
      setEnableLocal(Boolean(loc.dbActive || loc.configured));
      setLocalUrl(loc.url || loc.defaultUrl || 'http://127.0.0.1:11434');
      setLocalModel(loc.model || 'qwen3.5:4b');
    }
    const rmt = aiKeys.find((k) => k.id === 'remote_llama');
    if (rmt) {
      setRemoteUrl(rmt.url || '');
      setRemoteModel(rmt.model || rmt.defaultModel || 'meta-llama/Llama-3.3-70B-Instruct-Turbo');
    }
    const nextModels = {};
    aiKeys.forEach((k) => {
      if (!k.isLocal && !k.isRemoteLlama) nextModels[k.id] = k.model || k.defaultModel || '';
    });
    setCloudModels(nextModels);
    setCloudKeys({});
  }, [aiModalOpen, aiKeys]);

  if (!aiModalOpen) return null;

  const scanLocal = async () => {
    setDiscovering(true);
    try {
      const data = await api.get('/api/ai/local-models');
      setLocalModels(data.models || []);
      if (data.models?.length && !localModel) setLocalModel(data.models[0]);
      notify(data.models?.length ? `Detected ${data.models.length} local Ollama model(s).` : 'No local Ollama daemon detected at 127.0.0.1:11434.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setDiscovering(false);
    }
  };

  const onSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        local_llama_form: '1',
        enable_local_llama: enableLocal ? '1' : '0',
        url_local_llama: localUrl,
        model_local_llama: localModel,
        url_remote_llama: remoteUrl,
        model_remote_llama: remoteModel,
        key_remote_llama: remoteKey
      };
      (aiKeys || []).filter((k) => !k.isLocal && !k.isRemoteLlama).forEach((k) => {
        if (cloudKeys[k.id]) payload[`key_${k.id}`] = cloudKeys[k.id];
        if (cloudModels[k.id]) payload[`model_${k.id}`] = cloudModels[k.id];
      });
      const res = await api.post('/api/settings/ai-keys', payload);
      await refreshMe();
      notify(`Updated engine pool: ${res.provider?.label || 'Saved'}`, { undoId: res.undoId });
      setAiModalOpen(false);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const cloudProviders = (aiKeys || []).filter((k) => !k.isLocal && !k.isRemoteLlama);

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setAiModalOpen(false); }}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label="Model Engine Configuration">
        <div className="row" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line-strong)' }}>
          <div>
            <div className="eyebrow" style={{ margin: 0 }}>AI setup</div>
            <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontSize: 21 }}>AI Models &amp; Connection</h2>
            <p className="mini" style={{ margin: '2px 0 0' }}>
              Use your own key. Keys are encrypted and only used for your account.
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAiModalOpen(false)}><X size={15} /></button>
        </div>

        <div className="param-group" style={{ marginBottom: 14 }}>
          <div className="eyebrow" style={{ margin: '0 0 6px' }}>Start free in 3 steps</div>
          <ol className="mini" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.75 }}>
            <li>Get a free key: <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer"><u>Groq</u></a>, <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer"><u>Google AI Studio</u></a> or <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer"><u>OpenRouter</u></a>.</li>
            <li>Tap a preset below, then paste the key into the matching box further down.</li>
            <li>Press Save. The model name in the top bar changes when it is connected.</li>
          </ol>
        </div>

        <div className="param-group" style={{ marginBottom: 14 }}>
          <div className="row">
            <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Cpu size={14} /> Active Model: <span>{provider?.label || 'Offline built-in helper'}</span>
            </span>
            <span className="pill pill-sage">{provider?.providers?.length || 0} connected</span>
          </div>
          <div className="actions" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <span className="mini" style={{ fontWeight: 600 }}>Quick Online 27B–70B Presets:</span>
            {ONLINE_MODEL_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn btn-xs btn-subtle"
                onClick={() => {
                  setCloudModels((prev) => ({ ...prev, [p.providerId]: p.model }));
                  notify(`Selected ${p.model}, enter your ${p.providerId.toUpperCase()} API key below and Save.`);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={onSave} className="stack">
          <div className="card card-tight">
            <div className="row" style={{ marginBottom: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={enableLocal} onChange={(e) => setEnableLocal(e.target.checked)} />
                Local Ollama Runtime (On-Device · Zero Cost)
              </label>
              <button type="button" className="btn btn-xs" onClick={scanLocal} disabled={discovering}>
                <RefreshCw size={11} /> {discovering ? 'Probing…' : 'Probe 11434'}
              </button>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Host Endpoint</label>
                <input className="input" style={{ fontFamily: 'var(--mono)', fontSize: 12 }} value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} />
              </div>
              <div className="field">
                <label>Model Tag</label>
                <input className="input" style={{ fontFamily: 'var(--mono)', fontSize: 12 }} list="ollama-models-list" value={localModel} onChange={(e) => setLocalModel(e.target.value)} placeholder="qwen3.5:4b" />
                <datalist id="ollama-models-list">
                  {localModels.map((m) => <option key={m} value={m} />)}
                </datalist>
              </div>
            </div>
          </div>

          <div className="card card-tight">
            <div className="eyebrow">OPENAI-COMPATIBLE / VLLM ENDPOINT</div>
            <div className="grid-2">
              <div className="field">
                <label>Completions URL</label>
                <input className="input" style={{ fontFamily: 'var(--mono)', fontSize: 12 }} value={remoteUrl} onChange={(e) => setRemoteUrl(e.target.value)} placeholder="https://api.together.xyz/v1/chat/completions" />
              </div>
              <div className="field">
                <label>Model Identifier</label>
                <input className="input" style={{ fontFamily: 'var(--mono)', fontSize: 12 }} value={remoteModel} onChange={(e) => setRemoteModel(e.target.value)} />
              </div>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>Bearer Credential (stored locally in SQLite)</label>
              <input className="input" type="password" value={remoteKey} onChange={(e) => setRemoteKey(e.target.value)} placeholder="Optional bearer token" />
            </div>
          </div>

          {cloudProviders.length > 0 && (
            <div className="card card-tight">
              <div className="eyebrow">CLOUD FAILOVER POOL (AUTOMATIC HTTP 429 ROTATION)</div>
              <div className="stack" style={{ gap: 10 }}>
                {cloudProviders.map((p) => (
                  <div key={p.id} className="grid-2" style={{ paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
                    <div className="field">
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <KeyRound size={11} /> {p.title}
                        {p.configured && <CheckCircle2 size={12} style={{ color: 'var(--sage)' }} />}
                      </label>
                      <input
                        className="input"
                        type="password"
                        value={cloudKeys[p.id] || ''}
                        onChange={(e) => setCloudKeys((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder={p.maskedKey ? `Configured (${p.maskedKey}), enter to replace` : p.placeholder}
                      />
                    </div>
                    <div className="field">
                      <label>Model</label>
                      <input
                        className="input"
                        style={{ fontFamily: 'var(--mono)', fontSize: 12 }}
                        value={cloudModels[p.id] || ''}
                        onChange={(e) => setCloudModels((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setAiModalOpen(false)}>Close</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Engine Pool'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
