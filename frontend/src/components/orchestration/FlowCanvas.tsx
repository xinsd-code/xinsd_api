'use client';

import { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  Edge,
  EdgeProps,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeChange,
  NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CanvasPosition, OrchestrationConfig, OrchestrationNode, OrchestrationNodeType } from '@/lib/types';
import {
  INPUT_NODE_ID,
  OUTPUT_NODE_ID,
  NODE_CARD_HEIGHT,
  NODE_CARD_WIDTH,
  ensureGraph,
  isSerialChain,
  resolveExecutionPlan,
} from '@/lib/orchestration-graph';
import { Icons } from '../Icons';
import ChainBreadcrumb from './ChainBreadcrumb';
import styles from '../orchestration.module.css';

export interface FlowNodeMeta {
  icon: React.ReactNode;
  label: string;
  color: string;
}

/** 历史数据或经 API 创建的编排可能带有当前版本不认识的节点类型（后端执行时原样透传），界面按「未知节点」展示而不是整页崩溃 */
export const UNKNOWN_NODE_META: FlowNodeMeta = { icon: <Icons.AlertTriangle size={14} />, label: '未知节点', color: 'compute' };

export const nodeMetaOf = (meta: Record<OrchestrationNodeType, FlowNodeMeta>, type: string): FlowNodeMeta =>
  meta[type as OrchestrationNodeType] ?? UNKNOWN_NODE_META;

interface PipelineNodeData extends Record<string, unknown> {
  node: OrchestrationNode;
  meta: FlowNodeMeta;
  index: number;
  reachable: boolean;
  active: boolean;
  summary: React.ReactNode;
  onDebug: (id: string) => void;
  onRemove: (id: string) => void;
}

type PipelineNode = Node<PipelineNodeData, 'pipeline'>;
type EndpointNode = Node<Record<string, never>, 'source' | 'sink'>;
type CanvasNode = PipelineNode | EndpointNode;

function PipelineNodeView({ data }: NodeProps<PipelineNode>) {
  const { node, meta, index, reachable, active, summary, onDebug, onRemove } = data;
  return (
    <div
      className={`${styles.nodeCard} ${active ? styles.active : ''} ${reachable ? '' : styles.nodeCardDetached}`}
      data-node-id={node.id}
      style={{ width: NODE_CARD_WIDTH, minHeight: NODE_CARD_HEIGHT }}
    >
      <Handle id="in" type="target" position={Position.Left} className={styles.flowHandle} />
      <span className={styles.nodeOrderBadge}>{reachable ? index + 1 : '·'}</span>
      <div className={styles.nodeCardHeader}>
        <span className={`${styles.nodeTypeTag} ${styles[meta.color]}`}>
          {meta.icon} {node.label || meta.label}
        </span>
        <div className={styles.nodeActions}>
          <button
            className={`${styles.nodeActionBtn} ${styles.debug}`}
            onClick={(event) => { event.stopPropagation(); onDebug(node.id); }}
            title="调试到此"
          >
            <Icons.Activity size={12} />
          </button>
          <button
            className={`${styles.nodeActionBtn} ${styles.delete}`}
            onClick={(event) => { event.stopPropagation(); onRemove(node.id); }}
            title="删除"
          >
            <Icons.Trash size={12} />
          </button>
        </div>
      </div>
      <div className={styles.nodeCardBody}>{summary}</div>
      {!reachable && <div className={styles.nodeDetachedHint}>未接入主链路，不会执行</div>}
      <Handle id="out" type="source" position={Position.Right} className={styles.flowHandle} />
    </div>
  );
}

function InputNodeView() {
  return (
    <div className={`${styles.endpointBox} ${styles.input} ${styles.flowItem}`} title="接口原始输出（可拖动）">
      <span className={styles.endpointIcon}><Icons.Server size={24} /></span>
      <span className={styles.endpointLabel}>INPUT</span>
      <Handle id="out" type="source" position={Position.Right} className={styles.flowHandle} />
    </div>
  );
}

function OutputNodeView() {
  return (
    <div className={`${styles.endpointBox} ${styles.output} ${styles.flowItem}`} title="编排后输出（可拖动）">
      <Handle id="in" type="target" position={Position.Left} className={styles.flowHandle} />
      <span className={styles.endpointIcon}><Icons.Monitor size={24} /></span>
      <span className={styles.endpointLabel}>OUTPUT</span>
    </div>
  );
}

const NODE_TYPES = {
  pipeline: PipelineNodeView,
  source: InputNodeView,
  sink: OutputNodeView,
};

const ENDPOINT_NODE_STYLE = {
  background: 'transparent',
  border: 'none',
  padding: 0,
  boxShadow: 'none',
  width: 80,
  height: 80,
};

const EDGE_OPTIONS = {
  type: 'orch' as const,
  markerEnd: { type: MarkerType.ArrowClosed, color: '#345f82', width: 14, height: 14 },
  style: { stroke: '#345f82', strokeWidth: 2 },
};

type OrchEdge = Edge;

const EDGE_CORNER = 16;
/** 箭头长度预留：线在目标端口圆点前收笔，让箭头尖正好落在圆点边缘。 */
const ARROW_CLEAR = 8;

/**
 * 往右的连线用水平切线的贝塞尔，弯曲再小也只是一条顺滑的弧，不会折出竖段。
 * 换到下一行（目标在源点左侧）才走行间折线；圆角按垂直间距收敛，
 * 竖段两端各留一个圆角且长度不为负，避免折返时描出一条竖线。
 */
function chainEdgePath(sx: number, sy: number, tx: number, ty: number): string {
  const endX = tx - ARROW_CLEAR;
  const dy = ty - sy;
  const ady = Math.abs(dy);
  const span = endX - sx;

  if (span > 0) {
    if (ady < 2) return `M ${sx} ${sy} L ${endX} ${sy}`;
    const bend = Math.min(span / 2, 120);
    return `M ${sx} ${sy} C ${sx + bend} ${sy}, ${endX - bend} ${ty}, ${endX} ${ty}`;
  }

  const dir = dy >= 0 ? 1 : -1;
  const radius = Math.min(EDGE_CORNER, ady / 4);
  if (radius < 4) {
    const bend = 48;
    return `M ${sx} ${sy} C ${sx + bend} ${sy}, ${endX - bend} ${ty}, ${endX} ${ty}`;
  }
  const laneY = (sy + ty) / 2;
  const innerX = sx + radius * 2;
  const outerX = tx - radius * 2;
  return [
    `M ${sx} ${sy}`,
    `L ${sx + radius} ${sy}`,
    `Q ${innerX} ${sy} ${innerX} ${sy + radius * dir}`,
    `L ${innerX} ${laneY - radius * dir}`,
    `Q ${innerX} ${laneY} ${sx + radius} ${laneY}`,
    `L ${tx - radius} ${laneY}`,
    `Q ${outerX} ${laneY} ${outerX} ${laneY + radius * dir}`,
    `L ${outerX} ${ty - radius * dir}`,
    `Q ${outerX} ${ty} ${tx - radius} ${ty}`,
    `L ${endX} ${ty}`,
  ].join(' ');
}

function OrchEdgeView(props: EdgeProps<OrchEdge>) {
  const { sourceX, sourceY, targetX, targetY, style, id, source, target, markerEnd } = props;
  // 端点用端口圆点的实测中心换算回画布坐标。React Flow 自带端点比圆点中心偏出一段，
  // 直接用会让线悬在节点外面。
  const measured = useStore((state) => {
    const dom = state.domNode;
    if (!dom) return null;
    const viewport = dom.querySelector('.react-flow__viewport');
    if (!viewport) return null;
    const pane = dom.getBoundingClientRect();
    const inverse = new DOMMatrix(getComputedStyle(viewport).transform).inverse();
    const centerOf = (nodeId: string, handleId: string) => {
      const node = dom.querySelector(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`);
      const handle = node?.querySelector(`.react-flow__handle[data-handleid="${CSS.escape(handleId)}"]`);
      if (!handle) return null;
      const box = handle.getBoundingClientRect();
      const point = inverse.transformPoint(new DOMPoint(
        box.left + box.width / 2 - pane.left,
        box.top + box.height / 2 - pane.top,
      ));
      return { x: point.x, y: point.y };
    };
    const from = centerOf(source, 'out');
    const to = centerOf(target, 'in');
    if (!from || !to) return null;
    return { sourceX: from.x, sourceY: from.y, targetX: to.x, targetY: to.y };
  });
  const from = measured || { sourceX, sourceY, targetX, targetY };
  const path = chainEdgePath(from.sourceX, from.sourceY, from.targetX, from.targetY);
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />;
}

const EDGE_TYPES = { orch: OrchEdgeView };

export interface FlowCanvasProps {
  config: OrchestrationConfig;
  meta: Record<OrchestrationNodeType, FlowNodeMeta>;
  editingNodeId: string | null;
  renderSummary: (node: OrchestrationNode) => React.ReactNode;
  onSelectNode: (id: string | null) => void;
  onSelectInput: () => void;
  onDebugNode: (id: string) => void;
  onRemoveNode: (id: string) => void;
  onReorderNode: (from: number, to: number) => void;
  onPositionsChange: (changes: { nodes: Record<string, CanvasPosition>; input?: CanvasPosition; output?: CanvasPosition }) => void;
  onDropNode: (type: OrchestrationNodeType) => void;
  onTidy: () => void;
  fitRequest: number;
}

function FlowCanvasInner({
  config,
  meta,
  editingNodeId,
  renderSummary,
  onSelectNode,
  onSelectInput,
  onDebugNode,
  onRemoveNode,
  onReorderNode,
  onPositionsChange,
  onDropNode,
  onTidy,
  fitRequest,
}: FlowCanvasProps) {
  const graph = useMemo(() => ensureGraph(config), [config]);
  const plan = useMemo(() => resolveExecutionPlan(graph), [graph]);
  const { fitView } = useReactFlow();

  const derivedNodes = useMemo<CanvasNode[]>(() => {
    const rank = new Map(plan.order.map((id, index) => [id, index]));
    const pipelineNodes: PipelineNode[] = graph.nodes.map((node) => ({
      id: node.id,
      type: 'pipeline',
      position: node.position!,
      data: {
        node,
        meta: nodeMetaOf(meta, node.type),
        index: rank.get(node.id) ?? -1,
        reachable: rank.has(node.id),
        active: editingNodeId === node.id,
        summary: renderSummary(node),
        onDebug: onDebugNode,
        onRemove: onRemoveNode,
      },
      selected: editingNodeId === node.id,
    }));
    const endpoints: EndpointNode[] = [
      { id: INPUT_NODE_ID, type: 'source', position: graph.layout!.input!, data: {}, deletable: false, style: ENDPOINT_NODE_STYLE },
      { id: OUTPUT_NODE_ID, type: 'sink', position: graph.layout!.output!, data: {}, deletable: false, style: ENDPOINT_NODE_STYLE },
    ];
    return [...endpoints, ...pipelineNodes];
  }, [editingNodeId, graph, meta, onDebugNode, onRemoveNode, plan.order, renderSummary]);

  // Local copy so dragging renders live; positions are committed to config when the drag ends.
  const [nodes, setNodes, applyLocalNodeChanges] = useNodesState<CanvasNode>(derivedNodes);
  useEffect(() => {
    // 保留 React Flow 写回的 measured 等内部字段：直接整体替换会让节点丢失测量值，
    // 触发「重新测量 → dimension change → 再替换」的无限更新循环
    setNodes((current) => {
      const existing = new Map(current.map((node) => [node.id, node] as const));
      return derivedNodes.map((node) => {
        const previous = existing.get(node.id);
        return previous ? { ...node, measured: previous.measured } : node;
      });
    });
  }, [derivedNodes, setNodes]);

  // 连线由节点顺序自动生成（串行单链），不支持手动增删改
  const derivedEdges = useMemo<OrchEdge[]>(() => (graph.edges || []).map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: 'out',
    targetHandle: 'in',
    selectable: false,
    deletable: false,
    ...EDGE_OPTIONS,
  })), [graph.edges]);

  // 缩略节点链路按执行顺序展示
  const orderedNodes = useMemo(() => (
    plan.order
      .map((id) => graph.nodes.find((node) => node.id === id))
      .filter((node): node is OrchestrationNode => Boolean(node))
  ), [graph.nodes, plan.order]);

  useEffect(() => {
    // Fit after nodes are measured (initial mount) and whenever the parent asks for it.
    const timer = window.setTimeout(() => { void fitView({ padding: 0.2, duration: fitRequest > 0 ? 200 : 0 }); }, 60);
    return () => window.clearTimeout(timer);
  }, [fitRequest, fitView]);

  const handleNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    for (const change of changes) {
      if (change.type === 'remove' && change.id !== INPUT_NODE_ID && change.id !== OUTPUT_NODE_ID) {
        onRemoveNode(change.id);
      }
    }
    applyLocalNodeChanges(changes.filter((change) => change.type !== 'remove'));

    const finished = changes.filter((change) => change.type === 'position' && change.dragging === false);
    if (finished.length === 0) return;
    const nodePositions: Record<string, CanvasPosition> = {};
    let input: CanvasPosition | undefined;
    let output: CanvasPosition | undefined;
    for (const change of finished) {
      if (change.type !== 'position') continue;
      const position = change.position || nodes.find((node) => node.id === change.id)?.position;
      if (!position) continue;
      if (change.id === INPUT_NODE_ID) input = position;
      else if (change.id === OUTPUT_NODE_ID) output = position;
      else nodePositions[change.id] = position;
    }
    onPositionsChange({ nodes: nodePositions, input, output });
  }, [applyLocalNodeChanges, nodes, onPositionsChange, onRemoveNode]);

  const handleDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    // 缩略链路的排序拖拽会冒泡到画布，不能当成新增节点
    if ((event.target as HTMLElement).closest('[data-chain-breadcrumb]')) return;
    const type = event.dataTransfer.getData('application/x-orch-type') as OrchestrationNodeType;
    if (!type || !meta[type]) return;
    onDropNode(type);
  }, [meta, onDropNode]);

  return (
    <div className={styles.flowCanvas}>
      <ReactFlow
        nodes={nodes}
        edges={derivedEdges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        nodesConnectable={false}
        onNodesChange={handleNodesChange}
        onNodeClick={(_, node) => {
          if (node.id === INPUT_NODE_ID) {
            onSelectInput();
            return;
          }
          if (node.id === OUTPUT_NODE_ID) return;
          onSelectNode(editingNodeId === node.id ? null : node.id);
        }}
        onPaneClick={() => onSelectNode(null)}
        onDrop={handleDrop}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
        defaultEdgeOptions={EDGE_OPTIONS}
        deleteKeyCode={['Backspace', 'Delete']}
        minZoom={0.2}
        maxZoom={2}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        proOptions={{ hideAttribution: true }}
        elevateEdgesOnSelect
      >
        <Background variant={BackgroundVariant.Dots} gap={28} size={1.4} color="#cbd5e1" />
        <MiniMap pannable zoomable nodeColor="#dceaff" className={styles.flowMiniMap} />
        <Controls position="bottom-left" showInteractive={false} />
        <div className={styles.flowSideStack}>
          <div className={styles.flowToolbar}>
            <button type="button" onClick={onTidy} title="按串行链每行 5 个重新排布">一键美化</button>
            <span>
              {plan.order.length} 个节点在主链路
              {plan.unreachable.length > 0 ? ` · ${plan.unreachable.length} 个未接入` : ''}
            </span>
          </div>
          {isSerialChain(config) && <ChainBreadcrumb
            nodes={orderedNodes}
            labelOf={(node) => node.label || nodeMetaOf(meta, node.type).label}
            onReorder={onReorderNode}
            onRemove={onRemoveNode}
          />}
        </div>
      </ReactFlow>
    </div>
  );
}

export default function FlowCanvas(props: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
