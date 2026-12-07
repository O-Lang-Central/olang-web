// O-Lang Compiler: Converts React Flow graph to .ol syntax

type NodeType = 'start' | 'ask' | 'calc' | 'if' | 'prompt' | 'ret';

interface NodeData {
  label: string;
  nodeType: NodeType;
  config: Record<string, string>;
}

interface GraphNode {
  id: string;
  data: NodeData;
}

interface GraphEdge {
  source: string;
  target: string;
}

interface CompilationResult {
  ol: string;
  errors: string[];
  warnings: string[];
}

export function compileToOL(
  nodes: GraphNode[],
  edges: GraphEdge[],
  workflowName: string = 'My Workflow',
  inputs: string[] = ['user_input']
): CompilationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const lines: string[] = [];
  
  // Track declared variables
  const declared = new Set(inputs);
  const allowedResolvers: string[] = [];
  
  // Build adjacency map
  const nextMap = new Map<string, string>();
  edges.forEach(e => {
    nextMap.set(e.source, e.target);
  });
  
  // Find start node
  const startNode = nodes.find(n => n.data.nodeType === 'start');
  if (!startNode) {
    errors.push('No Start node found.');
    return { ol: '', errors, warnings };
  }
  
  // Traverse the workflow
  const visited = new Set<string>();
  let currentId: string | undefined = startNode.id;
  const steps: string[] = [];
  let stepNum = 1;
  
  while (currentId) {
    if (visited.has(currentId)) {
      errors.push(`Loop detected at node ${currentId} — O-Lang workflows cannot loop by design.`);
      break;
    }
    visited.add(currentId);
    
    const node = nodes.find(n => n.id === currentId);
    if (!node) break;
    
    const { nodeType, config } = node.data;
    
    if (nodeType === 'ask') {
      const tool = config.tool?.trim();
      const args = config.args?.trim() || '';
      const save = config.save?.trim();
      
      if (!tool) {
        errors.push(`Step ${stepNum}: Ask node missing tool/resolver name.`);
      } else {
        if (!allowedResolvers.includes(tool)) {
          allowedResolvers.push(tool);
        }
        
        const argsList = args.split('\n').filter(x => x.trim()).map(a => `"${a.trim()}"`).join(' ');
        steps.push(`Step ${stepNum}: Ask ${tool} ${argsList}`);
        
        if (save) {
          if (!/^[A-Za-z_]\w*$/.test(save)) {
            errors.push(`Step ${stepNum}: "Save as" must be a valid variable name (letters, digits, underscore).`);
          } else {
            steps.push(`Save as ${save}`);
            declared.add(save);
          }
        }
      }
    } else if (nodeType === 'calc') {
      const text = config.text?.trim() || '';
      const save = config.save?.trim();
      
      steps.push(`Step ${stepNum}: Calculate "${text}"`);
      
      if (save) {
        if (!/^[A-Za-z_]\w*$/.test(save)) {
          errors.push(`Step ${stepNum}: "Save as" must be a valid variable name.`);
        } else {
          steps.push(`Save as ${save}`);
          declared.add(save);
        }
      }
    } else if (nodeType === 'ret') {
      const vars = config.vars?.split(',').map(v => v.trim()).filter(Boolean) || [];
      
      if (vars.length === 0) {
        errors.push('Return node must specify at least one variable to return.');
      } else {
        vars.forEach(v => {
          if (!declared.has(v)) {
            errors.push(`Return: variable "${v}" is not defined.`);
          }
        });
        steps.push(`Return ${vars.join(', ')}`);
      }
      break; // Stop traversal after Return
    }
    
    stepNum++;
    currentId = nextMap.get(currentId);
  }
  
  // Check for unconnected nodes
  const connectedNodes = new Set(visited);
  const unconnected = nodes.filter(n => !connectedNodes.has(n.id) && n.data.nodeType !== 'start');
  if (unconnected.length > 0) {
    warnings.push(`${unconnected.length} node(s) are not connected to the workflow and will be ignored.`);
  }
  
  // Check for missing Return
  if (!steps.some(s => s.startsWith('Return'))) {
    errors.push('Workflow must end with a Return node.');
  }
  
  // Check for at least one Ask
  if (allowedResolvers.length === 0) {
    errors.push('Workflow must have at least one Ask node (resolver call).');
  }
  
  // Build the .ol output
  lines.push(`Workflow "${workflowName}" with ${inputs.join(', ')}`);
  lines.push('');
  lines.push('Allow resolvers:');
  allowedResolvers.forEach(r => lines.push(`- ${r}`));
  lines.push('');
  steps.forEach(s => lines.push(s));
  lines.push('');
  
  return {
    ol: lines.join('\n'),
    errors,
    warnings,
  };
}