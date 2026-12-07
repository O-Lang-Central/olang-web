'use client';

import { useCallback, useState } from 'react';
// import { compileToOL } from '@/lib/ol-compiler';
import {
  ReactFlow,
  Controls,
  Background,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Node,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';


const NODE_TYPES = {
  start:  { label: 'Start',          color: '#64748b' },
  ask:    { label: 'Ask Tool',       color: '#1a56db' },
  calc:   { label: 'Calculate',      color: '#7c3aed' },
  if:     { label: 'If Condition',   color: '#d97706' },
  prompt: { label: 'Human Approval', color: '#e11d48' },
  ret:    { label: 'Return',         color: '#059669' },
} as const;

type NodeTypeKey = keyof typeof NODE_TYPES;

type BuilderData = {
  label: string;
  nodeType: NodeTypeKey;
  config: Record<string, string>;
};

type BuilderNode = Node<BuilderData>;

const nodeStyle = (color: string) => ({
  border: `1.5px solid ${color}`,
  borderRadius: 6,
  background: '#ffffff',
  color: '#1e293b',
  padding: '4px 8px',
  width: 150,
  fontSize: 12,
  textAlign: 'center' as const,
  boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
});

const initialNodes: BuilderNode[] = [
  {
    id: 'start',
    type: 'input',
    position: { x: 250, y: 50 },
    data: { label: 'Start', nodeType: 'start', config: {} },
    style: nodeStyle(NODE_TYPES.start.color),
  },
];

export default function VisualBuilderClient() {
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compiledOutput, setCompiledOutput] = useState<string | null>(null);

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            markerEnd: { type: MarkerType.ArrowClosed, color: '#64748b' },
            style: { stroke: '#64748b', strokeWidth: 1.5 },
          },
          eds
        )
      ),
    [setEdges]
  );

  const addNode = (type: NodeTypeKey) => {
    const meta = NODE_TYPES[type];
    const id = `node_${Date.now()}`;
    const newNode: BuilderNode = {
      id,
      type: type === 'ret' ? 'output' : 'default',
      position: { x: 250, y: 100 + nodes.length * 70 },
      data: { label: meta.label, nodeType: type, config: {} },
      style: nodeStyle(meta.color),
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedId(id);
  };

  const updateConfig = (key: string, value: string) => {
    if (!selectedId) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedId
          ? { ...n, data: { ...n.data, config: { ...n.data.config, [key]: value } } }
          : n
      )
    );
  };

  const deleteSelected = () => {
    if (!selectedId || selectedId === 'start') return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedId && e.target !== selectedId));
    setSelectedId(null);
  };

  const inputClass =
    'w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  return (
    <div className="flex h-full w-full bg-gray-50">
      <div className="w-56 bg-white border-r border-gray-200 p-3 flex flex-col shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-3">Add Node</h2>
        <div className="space-y-1.5 overflow-y-auto">
          {(Object.keys(NODE_TYPES) as NodeTypeKey[])
            .filter((t) => t !== 'start')
            .map((type) => (
              <button
                key={type}
                onClick={() => addNode(type)}
                className="w-full py-2 px-3 rounded-md text-left text-xs font-medium text-slate-700 hover:bg-gray-50 transition-colors border border-gray-200"
                style={{ borderLeft: `3px solid ${NODE_TYPES[type].color}` }}
              >
                {NODE_TYPES[type].label}
              </button>
            ))}
        </div>

        <div className="mt-auto pt-3 border-t border-gray-200">
         <button 
  onClick={async () => {
    setCompiledOutput("⏳ Compiling via O-Lang Kernel...");
    
    try {
      const response = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: nodes.map(n => ({ id: n.id, data: n.data })),
          edges: edges.map(e => ({ source: e.source, target: e.target })),
          name: 'My Workflow',
          inputs: ['user_input'] // You can make this dynamic later from a settings panel
        })
      });

      const data = await response.json();

      if (!data.ok || (data.errors && data.errors.length > 0)) {
        const errorMsg = (data.errors || []).join('\n') || data.message || 'Unknown compilation error';
        setCompiledOutput('❌ KERNEL COMPILATION ERRORS:\n\n' + errorMsg + 
          (data.warnings?.length > 0 ? '\n\n⚠️ WARNINGS:\n' + data.warnings.join('\n') : ''));
      } else {
        let output = data.ol;
        if (data.warnings && data.warnings.length > 0) {
          output += '\n\n⚠️ WARNINGS:\n' + data.warnings.join('\n');
        }
        setCompiledOutput(output);
      }
    } catch (err) {
      console.error('Compilation request failed:', err);
      setCompiledOutput('❌ Failed to reach the O-Lang Kernel compiler. Is the backend running?');
    }
  }}
  className="w-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2 px-3 rounded-md transition-colors shadow-sm"
>
  Compile to .ol
</button>
        </div>
      </div>

      <div className="flex-1 relative bg-gray-50">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => setSelectedId(node.id)}
          onPaneClick={() => setSelectedId(null)}
          fitView
          minZoom={0.3}
          maxZoom={2}
          defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        >
          <Controls />
          <Background color="#cbd5e1" gap={16} size={1} />
        </ReactFlow>
      </div>

      <div className="w-72 bg-white border-l border-gray-200 p-4 overflow-y-auto shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-3">Configure</h2>

        {selectedNode ? (
          <div className="space-y-3">
            <div className="p-2.5 bg-gray-50 rounded-md border border-gray-200">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-0.5">Node Type</p>
              <p className="text-slate-900 font-semibold text-sm">{selectedNode.data.label}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">ID: {selectedNode.id}</p>
            </div>

            {selectedNode.data.nodeType === 'ask' && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs text-slate-700 mb-1">Tool / resolver</label>
                  <input
                    className={inputClass}
                    placeholder="notify-telegram"
                    value={selectedNode.data.config.tool ?? ''}
                    onChange={(e) => updateConfig('tool', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-700 mb-1">Arguments</label>
                  <textarea
                    className={inputClass}
                    rows={2}
                    placeholder="{user_input}"
                    value={selectedNode.data.config.args ?? ''}
                    onChange={(e) => updateConfig('args', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-700 mb-1">Save result as</label>
                  <input
                    className={inputClass}
                    placeholder="response"
                    value={selectedNode.data.config.save ?? ''}
                    onChange={(e) => updateConfig('save', e.target.value)}
                  />
                </div>
              </div>
            )}

            {selectedNode.data.nodeType === 'calc' && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs text-slate-700 mb-1">Text</label>
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={selectedNode.data.config.text ?? ''}
                    onChange={(e) => updateConfig('text', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-700 mb-1">Save result as</label>
                  <input
                    className={inputClass}
                    placeholder="result"
                    value={selectedNode.data.config.save ?? ''}
                    onChange={(e) => updateConfig('save', e.target.value)}
                  />
                </div>
              </div>
            )}

            {selectedNode.data.nodeType === 'ret' && (
              <div>
                <label className="block text-xs text-slate-700 mb-1">Variables to return</label>
                <input
                  className={inputClass}
                  placeholder="response"
                  value={selectedNode.data.config.vars ?? ''}
                  onChange={(e) => updateConfig('vars', e.target.value)}
                />
              </div>
            )}

            {(selectedNode.data.nodeType === 'if' || selectedNode.data.nodeType === 'prompt') && (
              <p className="text-xs text-slate-500">
                Fields for this node come next, once the compiler is wired in.
              </p>
            )}

            {selectedNode.id !== 'start' && (
              <button
                onClick={deleteSelected}
                className="w-full mt-3 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 font-medium py-1.5 px-3 rounded-md transition-colors text-xs"
              >
                Delete node
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500 mt-10">
            Click a node on the canvas to configure it.
          </p>
        )}
      </div>
      {/* Compiled Output Modal */}
{compiledOutput !== null && (
  <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
    <div className="bg-white rounded-lg shadow-2xl max-w-3xl w-full max-h-[80vh] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200">
        <h3 className="text-lg font-bold text-slate-900">
          {compiledOutput.startsWith('❌') ? 'Compilation Errors' : 'Compiled .ol'}
        </h3>
        <div className="flex gap-2">
          <button
            onClick={() => {
              navigator.clipboard.writeText(compiledOutput);
            }}
            className="px-3 py-1.5 text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors"
          >
            Copy
          </button>
          <button
            onClick={() => setCompiledOutput(null)}
            className="px-3 py-1.5 text-sm bg-red-100 hover:bg-red-200 text-red-700 rounded-md transition-colors"
          >
            Close
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        <pre className="text-sm font-mono text-slate-900 whitespace-pre-wrap bg-slate-50 p-4 rounded-md border border-slate-200">
          {compiledOutput}
        </pre>
      </div>
    </div>
  </div>
)}
    </div>
  );
}