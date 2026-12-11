import React, { useState } from 'react';
import { Plus, Trash2, GraduationCap, ArrowRight, BookOpen, ShieldCheck, Layers } from 'lucide-react';
import { LiquidHorizonNav, LiquidChamberStage, ChamberFlowFooter } from './BotanicalMotion';

const UNIVERSITY_TEMPLATES = [
  {
    key: 'ui',
    label: 'University of Ibadan (UI)',
    institution: 'University of Ibadan (UI)',
    faculty: 'Faculty of Science · Department of Computer Science',
    course_code: 'CSC 201',
    title: 'Data Structures & Algorithms',
    level: '200 Level',
    semester: 'First Semester',
    credit_units: '3 Units',
    lecturer: '',
    synopsis: 'Foundational abstract data types, asymptotic analysis, linear and hierarchical data structures, and recursive sorting/searching algorithms aligned with NUC CCMAS.',
    pedagogy_style: 'NUC CCMAS Lecture Notes · Formal Definitions, Worked Dry-Runs & Tutorial Sheets',
    caPct: 30,
    labPct: 0,
    examPct: 70,
    rule: 'Keep asymptotic notation and data-structure invariants consistent; never invoke a structure before its prerequisite lecture week.',
    reading_list: [
      'Cormen, Leiserson, Rivest & Stein — Introduction to Algorithms (CLRS)',
      'Goodrich, Tamassia & Goldwasser — Data Structures and Algorithms'
    ],
    assessments: [
      { prompt: 'Compute the maximum number of nodes in a binary tree of height 4 (root at height 0).', expression: '2^5 - 1', answer_key: '31', a11y_alt: 'Maximum nodes in binary tree of height 4' },
      { prompt: 'Evaluate the number of comparisons in a complete binary search over 1024 sorted records (ceil(log2(1024))).', expression: '10', answer_key: '10', a11y_alt: 'Binary search steps for 1024 elements' }
    ],
    modules: [
      {
        title: 'Week 1: Abstract Data Types & Asymptotic Notation',
        objective: 'Define ADTs formally and prove Big-O, Omega, and Theta complexity bounds.',
        key_terms: 'ADT, Big-O, Omega, Theta, Time-Space Tradeoff',
        worked_example: 'Step-by-step upper-bound proof showing 3n^2 + 5n + 2 = O(n^2) with witness constants c and n0.',
        reading: 'CLRS Ch. 3 · Growth of Functions'
      },
      {
        title: 'Week 2: Arrays, Linked Lists, Stacks & Queues',
        objective: 'Contrast contiguous memory vs pointer-linked nodes and trace stack/queue operations.',
        key_terms: 'Singly Linked List, LIFO Stack, FIFO Queue, Circular Buffer',
        worked_example: 'Infix-to-postfix expression conversion using a stack on (A + B) * (C - D).',
        reading: 'CLRS Ch. 10 · Elementary Data Structures'
      },
      {
        title: 'Week 3: Trees, Binary Search Trees & Traversals',
        objective: 'Construct BSTs and execute preorder, inorder, and postorder traversals.',
        key_terms: 'Binary Tree, BST Invariant, Inorder Traversal, Tree Height',
        worked_example: 'Insert [45, 22, 70, 14, 30, 60] into an empty BST and trace inorder sorted output.',
        reading: 'CLRS Ch. 12 · Binary Search Trees'
      },
      {
        title: 'Week 4: Divide-and-Conquer Sorting & Recurrences',
        objective: 'Analyze Merge Sort and Quick Sort using recursion trees and the Master Theorem.',
        key_terms: 'Merge Sort, Quick Sort, Partition, Master Theorem',
        worked_example: 'Dry-run Merge Sort on [38, 27, 43, 3, 9, 82, 10] and solve T(n) = 2T(n/2) + cn.',
        reading: 'CLRS Ch. 2 & Ch. 4 · Divide-and-Conquer'
      }
    ]
  },
  {
    key: 'oau',
    label: 'Obafemi Awolowo University (OAU)',
    institution: 'Obafemi Awolowo University (OAU), Ile-Ife',
    faculty: 'Faculty of Technology · Electronic & Electrical Engineering',
    course_code: 'EEE 201',
    title: 'Applied Electricity & Circuit Analysis',
    level: '200 Level',
    semester: 'Harmattan Semester',
    credit_units: '3 Units',
    lecturer: '',
    synopsis: 'DC and AC linear circuit laws, network reduction theorems, first-order transient dynamics, and steady-state phasor analysis for 200-Level engineering cohorts.',
    pedagogy_style: 'OAU Harmattan/Rain Engineering Courseware · Strict SI Units, Circuit Proofs & Worked Problems',
    caPct: 30,
    labPct: 10,
    examPct: 60,
    rule: 'Enforce strict SI units and passive sign convention across every circuit derivation, lab sheet, and worked example.',
    reading_list: [
      'Alexander & Sadiku — Fundamentals of Electric Circuits',
      'Nilsson & Riedel — Electric Circuits'
    ],
    assessments: [
      { prompt: 'Find the total equivalent resistance (Ohms) of two 12-Ohm resistors in parallel connected in series with a 4-Ohm resistor.', expression: '(12*12)/(12+12) + 4', answer_key: '10', a11y_alt: 'Series-parallel resistance calculation' }
    ],
    modules: [
      {
        title: 'Module 1: Circuit Elements, Ohm’s Law & Kirchhoff’s Laws',
        objective: 'Formulate KCL and KVL equations for multi-loop resistive networks.',
        key_terms: 'KCL, KVL, Passive Sign Convention, Dependent Sources',
        worked_example: 'Solve branch currents and power dissipation in a 2-loop resistive bridge.',
        reading: 'Sadiku Ch. 2 · Basic Laws'
      },
      {
        title: 'Module 2: Nodal, Mesh & Thevenin/Norton Equivalents',
        objective: 'Reduce linear DC networks into Thevenin and Norton equivalents for load matching.',
        key_terms: 'Nodal Voltage, Mesh Current, Thevenin Voltage, Maximum Power Transfer',
        worked_example: 'Compute V_th, R_th, and maximum load power across terminals a–b.',
        reading: 'Sadiku Ch. 3 & Ch. 4 · Circuit Theorems'
      },
      {
        title: 'Module 3: Inductors, Capacitors & RC/RL Transients',
        objective: 'Derive natural and step responses for first-order RC and RL circuits.',
        key_terms: 'Time Constant tau, Natural Response, Forced Response, Continuity of v_C and i_L',
        worked_example: 'Evaluate capacitor voltage v_C(t) for t >= 0 after switch closure at t = 0.',
        reading: 'Sadiku Ch. 7 · First-Order Circuits'
      },
      {
        title: 'Module 4: Sinusoidal Steady-State & Phasor Analysis',
        objective: 'Transform time-domain sinusoids into phasors and compute AC impedance and power factor.',
        key_terms: 'Phasor, Complex Impedance, Apparent Power, Power Factor Correction',
        worked_example: 'Calculate RMS current, real power (W), and reactive power (VAR) in an RLC branch.',
        reading: 'Sadiku Ch. 9 · Sinusoids and Phasors'
      }
    ]
  },
  {
    key: 'unilag',
    label: 'University of Lagos (UNILAG)',
    institution: 'University of Lagos (UNILAG)',
    faculty: 'Faculty of Law · Commercial & Industrial Law',
    course_code: 'CIL 301',
    title: 'Law of Contract & Commercial Transactions',
    level: '300 Level',
    semester: 'First Semester',
    credit_units: '4 Units',
    lecturer: '',
    synopsis: 'Formation, terms, vitiating elements, discharge, and remedies in Nigerian and Commonwealth contract law with problem-question methodology (IRAC).',
    pedagogy_style: 'Case-Law & Statutory Lecture Pack · IRAC Problem Questions & Leading Authorities',
    caPct: 30,
    labPct: 0,
    examPct: 70,
    rule: 'Cite binding Nigerian and Commonwealth case authorities accurately and distinguish ratio decidendi from obiter dicta.',
    reading_list: [
      'Sagay — Nigerian Law of Contract',
      'Treitel — The Law of Contract'
    ],
    assessments: [
      { prompt: 'In IRAC legal analysis, how many core structural stages are required (Issue, Rule, Application, Conclusion)?', expression: '4', answer_key: '4', a11y_alt: 'Number of IRAC analysis stages' }
    ],
    modules: [
      {
        title: 'Topic 1: Offer, Acceptance & Intention to Create Legal Relations',
        objective: 'Distinguish binding offers from invitations to treat using Nigerian & English case law.',
        key_terms: 'Invitation to Treat, Postal Rule, Counter-Offer, Legal Intention',
        worked_example: 'Apply Carlill v Carbolic Smoke Ball Co. and Pharmaceutical Society v Boots to an e-commerce listing.',
        reading: 'Sagay Ch. 2 · Agreement'
      },
      {
        title: 'Topic 2: Consideration & Promissory Estoppel',
        objective: 'Evaluate adequacy vs sufficiency of consideration and equitable estoppel shields.',
        key_terms: 'Executory Consideration, Past Consideration, Pinnel’s Rule, High Trees Estoppel',
        worked_example: 'IRAC problem question on part-payment of commercial debt during economic force majeure.',
        reading: 'Sagay Ch. 3 · Consideration'
      },
      {
        title: 'Topic 3: Terms, Exclusion Clauses & Vitiating Elements',
        objective: 'Classify conditions vs warranties and analyze misrepresentation, mistake, and duress.',
        key_terms: 'Condition, Warranty, Contra Proferentem, Fundamental Breach',
        worked_example: 'Draft an advisory opinion on an unsigned dry-cleaning receipt exemption clause.',
        reading: 'Sagay Ch. 5 & Ch. 8'
      },
      {
        title: 'Topic 4: Discharge of Contract & Remedies for Breach',
        objective: 'Apply Hadley v Baxendale remoteness tests and assess equitable remedies.',
        key_terms: 'Frustration, Anticipatory Breach, Remoteness of Damage, Specific Performance',
        worked_example: 'Quantify expectation vs reliance damages in a delayed commercial supply contract.',
        reading: 'Sagay Ch. 14 · Remedies'
      }
    ]
  },
  {
    key: 'abu',
    label: 'Ahmadu Bello University (ABU)',
    institution: 'Ahmadu Bello University (ABU), Zaria',
    faculty: 'Faculty of Basic Medical Sciences · Human Anatomy',
    course_code: 'ANA 201',
    title: 'Gross Anatomy of the Upper & Lower Limbs',
    level: '200 Level',
    semester: 'First Semester',
    credit_units: '3 Units',
    lecturer: '',
    synopsis: 'Regional osteology, myology, neurovascular bundles, and clinical correlations of the human limbs for preclinical medical and allied health students.',
    pedagogy_style: 'Pre-Clinical Medical Lecture Notes · Anatomical Terminology, Clinical Correlates & Dissection Checkpoints',
    caPct: 30,
    labPct: 10,
    examPct: 60,
    rule: 'Use standard Terminologia Anatomica naming and connect every anatomical structure to its clinical nerve/vascular correlate.',
    reading_list: [
      'Moore, Dalley & Agur — Clinically Oriented Anatomy',
      'Snell — Clinical Anatomy by Regions'
    ],
    assessments: [
      { prompt: 'How many spinal nerve roots contribute to the typical brachial plexus (C5 through T1)?', expression: '5', answer_key: '5', a11y_alt: 'Spinal roots of the brachial plexus' }
    ],
    modules: [
      {
        title: 'Unit 1: Pectoral Region, Axilla & Brachial Plexus',
        objective: 'Trace the roots, trunks, divisions, cords, and terminal branches of the brachial plexus.',
        key_terms: 'Axillary Artery, Brachial Plexus, Erb-Duchenne Palsy, Klumpke Palsy',
        worked_example: 'Clinical vignette: waiter’s tip deformity following upper trunk (C5–C6) traction injury.',
        reading: 'Moore Ch. 6 · Upper Limb'
      },
      {
        title: 'Unit 2: Arm, Cubital Fossa & Forearm Compartments',
        objective: 'Identify flexor/extensor compartments, arterial anastomoses, and median/ulnar/radial courses.',
        key_terms: 'Radial Groove, Cubital Fossa, Carpal Tunnel, Wrist Drop',
        worked_example: 'Correlate mid-shaft humeral fracture with radial nerve palsy and sensory loss.',
        reading: 'Moore Ch. 6 · Arm & Forearm'
      },
      {
        title: 'Unit 3: Gluteal Region, Thigh & Femoral Triangle',
        objective: 'Map boundaries and contents of the femoral triangle and sciatic nerve safe-injection zone.',
        key_terms: 'Femoral Sheath, Sciatic Nerve, Trendelenburg Sign, Saphenous Opening',
        worked_example: 'Anatomical basis for choosing the superolateral gluteal quadrant for IM injections.',
        reading: 'Moore Ch. 5 · Lower Limb'
      }
    ]
  },
  {
    key: 'oxford',
    label: 'Oxford / Cambridge Tutorial',
    institution: 'University of Oxford',
    faculty: 'Faculty of History · Politics, Philosophy & Economics',
    course_code: 'HIST 204',
    title: 'Comparative Modern Political Thought',
    level: 'Undergraduate · Year 2',
    semester: 'Michaelmas Term',
    credit_units: '8 Tutorials',
    lecturer: '',
    synopsis: 'Primary-text seminar exploring sovereignty, constitutionalism, political economy, and postcolonial statehood across four centuries.',
    pedagogy_style: 'Oxbridge Weekly Tutorial · Primary-Source Reading List, Dialectic Prompts & Essay Seminar',
    caPct: 20,
    labPct: 0,
    examPct: 80,
    rule: 'Ground every claim in exact primary-text citations and engage strongest counter-arguments directly.',
    reading_list: [
      'Hobbes — Leviathan (Cambridge Texts)',
      'Locke — Two Treatises of Government',
      'Fanon — The Wretched of the Earth'
    ],
    assessments: [
      { prompt: 'How many weekly tutorial essays constitute a full 8-week Oxford Michaelmas term sequence?', expression: '8', answer_key: '8', a11y_alt: 'Number of weekly tutorial essays' }
    ],
    modules: [
      {
        title: 'Week 1: Sovereignty & Social Contract Foundations',
        objective: 'Compare Hobbesian absolutism and Lockean consent-based legitimacy.',
        key_terms: 'State of Nature, Sovereign Covenant, Tacit Consent, Right of Resistance',
        worked_example: 'Tutorial essay prompt: "Does Locke escape Hobbes’s dilemma of enforcement?"',
        reading: 'Leviathan Ch. 13–17; Second Treatise Ch. 2–9'
      },
      {
        title: 'Week 2: Constitutionalism & Separation of Powers',
        objective: 'Assess Montesquieu and Mill on institutional checks and individual liberty.',
        key_terms: 'Separation of Powers, Harm Principle, Tyranny of the Majority',
        worked_example: 'Primary-source seminar comparison of Spirit of the Laws Book XI and On Liberty Ch. 1.',
        reading: 'Montesquieu Book XI; Mill — On Liberty'
      },
      {
        title: 'Week 3: Decolonization & Postcolonial Statehood',
        objective: 'Analyze anti-colonial constitutional thought across West Africa and the Caribbean.',
        key_terms: 'Self-Determination, Pan-Africanism, Postcolonial Constitutionalism',
        worked_example: 'Compare Nkrumah, Awolowo, and Fanon on federal vs unitary post-independence governance.',
        reading: 'Awolowo — Path to Nigerian Freedom; Fanon Ch. 1'
      }
    ]
  },
  {
    key: 'mit',
    label: 'MIT / International STEM',
    institution: 'Massachusetts Institute of Technology (MIT)',
    faculty: 'Department of Electrical Engineering & Computer Science',
    course_code: '6.036',
    title: 'Introduction to Machine Learning',
    level: 'Undergraduate / Graduate',
    semester: 'Fall Semester',
    credit_units: '12 Units',
    lecturer: '',
    synopsis: 'Mathematical foundations of supervised learning, optimization, neural architectures, generalization bounds, and probabilistic modeling.',
    pedagogy_style: 'International STEM Lecture Notes · Formal Vector Proofs, Pseudocode & Problem-Set Scaffolding',
    caPct: 40,
    labPct: 25,
    examPct: 35,
    rule: 'Maintain consistent matrix/vector dimensional notation and verify shape compatibility in every derivation.',
    reading_list: [
      'Bishop — Pattern Recognition and Machine Learning',
      'Goodfellow, Bengio & Courville — Deep Learning'
    ],
    assessments: [
      { prompt: 'For an input vector in R^4 and a hidden layer of 6 units with biases, how many total trainable parameters are in the layer?', expression: '4*6 + 6', answer_key: '30', a11y_alt: 'Trainable parameters in a dense layer' }
    ],
    modules: [
      {
        title: 'Lecture 1: Linear Classifiers & Hyperplane Geometry',
        objective: 'Formulate separating hyperplanes, signed margins, and perceptron convergence.',
        key_terms: 'Hyperplane, Margin, Feature Map, Perceptron Update',
        worked_example: 'Compute signed distance from x = (2, -1) to hyperplane w = (3, 4), b = -1.',
        reading: 'MIT 6.036 Notes · Ch. 2'
      },
      {
        title: 'Lecture 2: Loss Functions & Gradient Descent',
        objective: 'Derive gradients for hinge, cross-entropy, and mean-squared-error objectives.',
        key_terms: 'Convexity, Learning Rate, Stochastic Gradient Descent, Regularization',
        worked_example: 'Execute two steps of SGD on L2-regularized logistic loss.',
        reading: 'MIT 6.036 Notes · Ch. 4'
      },
      {
        title: 'Lecture 3: Neural Networks & Backpropagation',
        objective: 'Compute exact reverse-mode Jacobians across multi-layer nonlinear networks.',
        key_terms: 'Chain Rule, Activation Function, Backpropagation, Vanishing Gradients',
        worked_example: 'Trace forward and backward passes through a 2-layer ReLU network.',
        reading: 'Goodfellow Ch. 6 · Deep Feedforward Networks'
      }
    ]
  }
];

const ACADEMIC_GUARDRAILS = [
  {
    id: 'prereq',
    name: 'Prerequisite Boundary Guardrail',
    severity: 'BLOCKING',
    description: 'Never assume or invoke theorems, algorithms, statutes, or formulas before the lecture week in which they are formally introduced.'
  },
  {
    id: 'notation',
    name: 'Notation & Terminology Consistency',
    severity: 'REVIEW',
    description: 'Maintain identical mathematical symbols, SI units, anatomical terms, and legal definitions across all lecture notes and tutorials.'
  },
  {
    id: 'worked',
    name: 'Level-Calibrated Worked Examples',
    severity: 'ADVISORY',
    description: 'Calibrate explanatory depth to the declared academic level and include step-by-step worked examples plus review questions.'
  },
  {
    id: 'citations',
    name: 'Academic Citation Grounding',
    severity: 'REVIEW',
    description: 'Ground proofs, case authorities, and readings in the listed course textbooks without fabricating case names or citations.'
  }
];

export default function UniversityCoursewareBuilder({ submitting, onCreateCourseware }) {
  const [step, setStep] = useState('identity');
  const [tplKey, setTplKey] = useState('');

  const [institution, setInstitution] = useState('');
  const [faculty, setFaculty] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState('');
  const [semester, setSemester] = useState('');
  const [creditUnits, setCreditUnits] = useState('');
  const [lecturer, setLecturer] = useState('');
  const [synopsis, setSynopsis] = useState('');

  const [modules, setModules] = useState([
    { title: '', objective: '', key_terms: '', worked_example: '', reading: '' }
  ]);
  const [activeModIdx, setActiveModIdx] = useState(0);
  const [showAllModules, setShowAllModules] = useState(false);

  const [pedagogyStyle, setPedagogyStyle] = useState('');
  const [caPct, setCaPct] = useState(30);
  const [labPct, setLabPct] = useState(0);
  const [examPct, setExamPct] = useState(70);
  const [readingText, setReadingText] = useState('');
  const [assessments, setAssessments] = useState([]);

  const [guardrailRule, setGuardrailRule] = useState('');
  const [enabledGuardrails, setEnabledGuardrails] = useState({ prereq: true, notation: true, worked: true, citations: true });

  const applyTemplate = (tpl) => {
    setTplKey(tpl.key);
    setInstitution(tpl.institution);
    setFaculty(tpl.faculty);
    setCourseCode(tpl.course_code);
    setTitle(tpl.title);
    setLevel(tpl.level);
    setSemester(tpl.semester);
    setCreditUnits(tpl.credit_units);
    setSynopsis(tpl.synopsis);
    setPedagogyStyle(tpl.pedagogy_style);
    setCaPct(tpl.caPct);
    setLabPct(tpl.labPct);
    setExamPct(tpl.examPct);
    setReadingText((tpl.reading_list || []).join('\n'));
    setAssessments((tpl.assessments || []).map((a) => ({ ...a })));
    setGuardrailRule(tpl.rule);
    setModules(tpl.modules.map((m) => ({ ...m })));
    setActiveModIdx(0);
  };

  const updateModule = (idx, patch) => {
    setModules((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const addModule = () => {
    setModules((prev) => {
      const next = [
        ...prev,
        {
          title: `Week ${prev.length + 1}: New Lecture Topic`,
          objective: '',
          key_terms: '',
          worked_example: '',
          reading: ''
        }
      ];
      setActiveModIdx(next.length - 1);
      return next;
    });
  };

  const expandTo8Weeks = () => {
    setModules((prev) => {
      if (prev.length >= 8) return prev;
      const next = [...prev];
      while (next.length < 8) {
        const w = next.length + 1;
        next.push({
          title: w === 8 ? `Week ${w}: Revision, Synthesis & Past Questions` : `Week ${w}: Core Topic ${w}`,
          objective: w === 8 ? 'Synthesize all prior modules and solve past examination questions.' : `Explain and apply Week ${w} concepts building on Week ${w - 1}.`,
          key_terms: '',
          worked_example: '',
          reading: ''
        });
      }
      return next;
    });
  };

  const removeModule = (idx) => {
    if (modules.length <= 1) return;
    setModules((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveModIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const updateAssessment = (idx, patch) => {
    setAssessments((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const addAssessment = () => {
    setAssessments((prev) => [...prev, { prompt: '', expression: '', answer_key: '', a11y_alt: '' }]);
  };

  const removeAssessment = (idx) => {
    setAssessments((prev) => prev.filter((_, i) => i !== idx));
  };

  const validModules = modules.filter((m) => m.title.trim());
  const gradeSum = (Number(caPct) || 0) + (Number(labPct) || 0) + (Number(examPct) || 0);
  const gradingPolicy = [
    caPct ? `${caPct}% Continuous Assessment (CA)` : '',
    labPct ? `${labPct}% Lab / Tutorial` : '',
    examPct ? `${examPct}% Examination` : ''
  ].filter(Boolean).join(' + ');

  const stage1Done = Boolean(institution.trim() && title.trim());
  const stage2Done = validModules.length > 0;
  const stage3Done = Boolean(pedagogyStyle.trim());

  const steps = [
    {
      id: 'identity',
      num: '01',
      label: 'Institution & Course',
      ctaLabel: 'Next: Weekly Syllabus & Modules',
      summary: courseCode.trim() ? `${courseCode.trim()} · ${level}` : institution.trim() || 'University & code',
      done: stage1Done,
      requirementHint: 'Enter a University/Institution and Course Title to unlock Stage 02.'
    },
    {
      id: 'modules',
      num: '02',
      label: 'Syllabus & Modules',
      ctaLabel: 'Next: Pedagogy & Assessments',
      summary: `${validModules.length} lecture module${validModules.length === 1 ? '' : 's'}`,
      done: stage2Done,
      requirementHint: 'Include at least one lecture module to unlock Stage 03.'
    },
    {
      id: 'pedagogy',
      num: '03',
      label: 'Grading & Quizzes',
      ctaLabel: 'Next: Academic Guardrails',
      summary: `${gradeSum}% grading · ${assessments.filter((a) => a.prompt.trim()).length} quiz item(s)`,
      done: stage3Done,
      requirementHint: 'Specify a pedagogy style to unlock Stage 04.'
    },
    {
      id: 'guardrails',
      num: '04',
      label: 'Guardrails & Create',
      summary: `${Object.values(enabledGuardrails).filter(Boolean).length} active guardrails`,
      done: Boolean(guardrailRule.trim()),
      requirementHint: 'Enter a primary academic guardrail to create your courseware.'
    }
  ];

  const handleLaunch = () => {
    if (!stage1Done || !stage2Done) return;
    const selectedGuardrails = ACADEMIC_GUARDRAILS.filter((g) => enabledGuardrails[g.id]);
    const readingList = readingText.split('\n').map((s) => s.trim()).filter(Boolean);
    onCreateCourseware({
      title: courseCode.trim() ? `${courseCode.trim()}: ${title.trim()}` : title.trim(),
      subtitle: [institution.trim(), level.trim(), semester.trim()].filter(Boolean).join(' · '),
      firstRule: guardrailRule.trim() || 'Maintain consistent academic notation and prerequisite order across all modules.',
      courseSetup: {
        institution,
        faculty,
        course_code: courseCode,
        level,
        semester,
        credit_units: creditUnits,
        lecturer,
        synopsis,
        pedagogy_style: pedagogyStyle,
        grading_policy: gradingPolicy,
        reading_list: readingList,
        unit_label: 'Lecture',
        index_label: 'Syllabus & Glossary',
        modules: validModules,
        assessments: assessments.filter((a) => a.prompt.trim() && a.answer_key.trim()),
        guardrails: selectedGuardrails
      }
    });
  };

  const renderModuleEditor = (mod, idx) => (
    <div key={idx} className="event-plan-card stack" style={{ gap: 11, background: 'var(--c-canvas)', padding: '15px 17px' }}>
      <div className="row">
        <span className="eyebrow" style={{ margin: 0 }}>
          Lecture Module #{idx + 1} of {modules.length}
          {idx > 0 ? ` · Prereq: Module ${idx}` : ' · Foundation'}
        </span>
        {modules.length > 1 && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeModule(idx)}>
            <Trash2 size={11} /> Remove
          </button>
        )}
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Lecture / Week Title *</label>
          <input
            value={mod.title}
            onChange={(e) => updateModule(idx, { title: e.target.value })}
            placeholder={`Week ${idx + 1}: Core Lecture Topic`}
          />
        </div>
        <div className="field">
          <label>Required Reading / Chapter Reference</label>
          <input
            value={mod.reading || ''}
            onChange={(e) => updateModule(idx, { reading: e.target.value })}
            placeholder="e.g. CLRS Ch. 3, Sadiku Ch. 2, Sagay Ch. 4"
          />
        </div>
      </div>

      <div className="field">
        <label>Learning Objective (what students can derive, prove, or apply)</label>
        <input
          value={mod.objective || ''}
          onChange={(e) => updateModule(idx, { objective: e.target.value })}
          placeholder="By the end of this lecture, students should be able to…"
        />
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Core Concepts, Theorems &amp; Key Terms</label>
          <textarea
            rows={2}
            value={mod.key_terms || ''}
            onChange={(e) => updateModule(idx, { key_terms: e.target.value })}
            placeholder="Comma-separated definitions, formulas, statutes, or symbols…"
          />
        </div>
        <div className="field">
          <label>Worked Example, Lab or Case Focus</label>
          <textarea
            rows={2}
            value={mod.worked_example || ''}
            onChange={(e) => updateModule(idx, { worked_example: e.target.value })}
            placeholder="Concrete problem, proof, clinical vignette, or case study worked in class…"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <LiquidHorizonNav
        id="university-courseware-setup"
        steps={steps}
        activeId={step}
        onSelect={setStep}
        gated
      />

      <LiquidChamberStage stageKey={step}>
        {/* STAGE 01 · UNIVERSITY INSTITUTION & COURSE IDENTITY */}
        {step === 'identity' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>Stage 01 · Institution &amp; Course Identity</div>
              <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                Select a University Template or Configure Any Institution
              </h2>
              <div className="mini">
                Ready-to-edit academic structures for Nigerian universities (UI, OAU, UNILAG, ABU) and international institutions (Oxford, MIT) — every field is customizable.
              </div>
            </div>

            <div className="specimen-slip-tray" role="group" aria-label="University templates">
              {UNIVERSITY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  className={`specimen-slip ${tplKey === tpl.key ? 'is-active' : ''}`}
                  onClick={() => applyTemplate(tpl)}
                >
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>

            <div className="grid-3">
              <div className="field">
                <label>University / Institution *</label>
                <input
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Course Code</label>
                <input value={courseCode} onChange={(e) => setCourseCode(e.target.value)} />
              </div>
              <div className="field">
                <label>Course Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="grid-4">
              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Faculty / College &amp; Department</label>
                <input value={faculty} onChange={(e) => setFaculty(e.target.value)} placeholder="e.g. Faculty of Science · Department of Computer Science" />
              </div>
              <div className="field">
                <label>Academic Level</label>
                <input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="100L, 200L, 400L, M.Sc." />
              </div>
              <div className="field">
                <label>Semester &amp; Credit Units</label>
                <div className="row" style={{ gap: 6 }}>
                  <input value={semester} onChange={(e) => setSemester(e.target.value)} placeholder="Harmattan / First" />
                  <input style={{ width: 82, flexShrink: 0 }} value={creditUnits} onChange={(e) => setCreditUnits(e.target.value)} placeholder="3 Units" />
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Course Lead / Lecturer (optional)</label>
                <input value={lecturer} onChange={(e) => setLecturer(e.target.value)} placeholder="e.g. Dr. A. O. Adeyemi" />
              </div>
              <div className="field">
                <label>Course Catalog Synopsis</label>
                <input value={synopsis} onChange={(e) => setSynopsis(e.target.value)} placeholder="Concise scope and academic aims of this course…" />
              </div>
            </div>

            <ChamberFlowFooter steps={steps} activeId={step} onSelect={setStep} gated />
          </section>
        )}

        {/* STAGE 02 · WEEKLY SYLLABUS, MODULES & PREREQUISITES */}
        {step === 'modules' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Stage 02 · Syllabus &amp; Prerequisite DAG</div>
                <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                  Weekly Lecture Modules, Concepts &amp; Worked Examples
                </h2>
                <div className="mini">
                  Modules are automatically linked into a cycle-checked prerequisite chain so each lecture builds strictly on prior definitions.
                </div>
              </div>
              <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-xs btn-subtle" onClick={() => setShowAllModules((v) => !v)}>
                  {showAllModules ? 'Focused Module View' : `Show All (${modules.length}) Open`}
                </button>
                {modules.length < 8 && (
                  <button type="button" className="btn btn-xs btn-secondary" onClick={expandTo8Weeks}>
                    <Layers size={11} /> Fill 8-Week Semester
                  </button>
                )}
                <button type="button" className="btn btn-xs btn-primary" onClick={addModule}>
                  <Plus size={11} /> Add Module
                </button>
              </div>
            </div>

            {showAllModules ? (
              <div className="stack" style={{ gap: 12 }}>
                {modules.map((mod, idx) => renderModuleEditor(mod, idx))}
              </div>
            ) : (
              <>
                <div className="specimen-slip-tray" role="tablist" aria-label="Lecture modules">
                  {modules.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={activeModIdx === idx}
                      className={`specimen-slip ${activeModIdx === idx ? 'is-active' : ''}`}
                      onClick={() => setActiveModIdx(idx)}
                    >
                      <span className="specimen-slip-kind">M{String(idx + 1).padStart(2, '0')}</span>
                      <span>{m.title.trim().replace(/^(Week|Module|Topic|Lecture|Unit)\s*\d+\s*:\s*/i, '') || `Module ${idx + 1}`}</span>
                    </button>
                  ))}
                  <button type="button" className="specimen-slip" style={{ borderStyle: 'dashed' }} onClick={addModule}>
                    <Plus size={12} /> <span>Add Week</span>
                  </button>
                </div>

                {modules[activeModIdx] && (
                  <LiquidChamberStage stageKey={`mod-focus-${activeModIdx}`}>
                    {renderModuleEditor(modules[activeModIdx], activeModIdx)}
                  </LiquidChamberStage>
                )}
              </>
            )}

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={`${validModules.length} prerequisite-linked lecture module(s)`}
            />
          </section>
        )}

        {/* STAGE 03 · PEDAGOGY, GRADING BREAKDOWN, READING LIST & STARTER ASSESSMENTS */}
        {step === 'pedagogy' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>Stage 03 · Pedagogy, Grading &amp; Starter Quizzes</div>
              <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                Assessment Structure, Textbooks &amp; Practice Problems
              </h2>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Pedagogy &amp; Lecture Delivery Style *</label>
                <input
                  value={pedagogyStyle}
                  onChange={(e) => setPedagogyStyle(e.target.value)}
                  placeholder="e.g. NUC CCMAS Lecture Notes, Worked Examples & Tutorial Sheets"
                />
              </div>
              <div className="field">
                <label>
                  Grading Breakdown{' '}
                  <span className="mini" style={{ color: gradeSum === 100 ? 'var(--c-signal)' : 'var(--ink-muted)' }}>
                    (Total: {gradeSum}%)
                  </span>
                </label>
                <div className="grid-3" style={{ gap: 6 }}>
                  <input type="number" min={0} max={100} value={caPct} onChange={(e) => setCaPct(Number(e.target.value) || 0)} title="Continuous Assessment %" placeholder="CA %" />
                  <input type="number" min={0} max={100} value={labPct} onChange={(e) => setLabPct(Number(e.target.value) || 0)} title="Lab / Tutorial %" placeholder="Lab %" />
                  <input type="number" min={0} max={100} value={examPct} onChange={(e) => setExamPct(Number(e.target.value) || 0)} title="Final Exam %" placeholder="Exam %" />
                </div>
              </div>
            </div>

            <div className="field">
              <label>Recommended Textbooks &amp; Primary Authorities (one per line)</label>
              <textarea
                rows={3}
                value={readingText}
                onChange={(e) => setReadingText(e.target.value)}
                placeholder="Author — Textbook Title (Edition)&#10;Secondary Reference or Statutory Source"
              />
            </div>

            <div className="stack" style={{ gap: 8 }}>
              <div className="row">
                <span className="eyebrow" style={{ margin: 0 }}>Starter Quiz / Safe-Math Assessment Questions ({assessments.length})</span>
                <button type="button" className="btn btn-xs btn-secondary" onClick={addAssessment}>
                  <Plus size={11} /> Add Question
                </button>
              </div>
              {assessments.map((q, idx) => (
                <div key={idx} className="event-plan-card stack" style={{ gap: 8, background: 'var(--c-canvas)', padding: '11px 13px' }}>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={q.prompt}
                      onChange={(e) => updateAssessment(idx, { prompt: e.target.value })}
                      placeholder="Question prompt for students…"
                    />
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeAssessment(idx)} title="Remove question">
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="grid-2" style={{ gap: 8 }}>
                    <input
                      className="input"
                      value={q.expression}
                      onChange={(e) => updateAssessment(idx, { expression: e.target.value })}
                      placeholder="Optional Safe-Math formula (e.g. (12*12)/(12+12) + 4)"
                    />
                    <input
                      className="input"
                      value={q.answer_key}
                      onChange={(e) => updateAssessment(idx, { answer_key: e.target.value })}
                      placeholder="Expected answer key (e.g. 10)"
                    />
                  </div>
                </div>
              ))}
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={gradingPolicy || 'Assessment policy configured'}
            />
          </section>
        )}

        {/* STAGE 04 · ACADEMIC AI GUARDRAILS & LAUNCH */}
        {step === 'guardrails' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>Stage 04 · Academic AI Guardrails &amp; Launch</div>
              <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                Prompt-Flowing Academic Guardrails
              </h2>
              <div className="mini">
                Every selected guardrail is injected directly into the AI drafting contract so generated lecture notes, proofs, and tutorials flow faithfully with your syllabus.
              </div>
            </div>

            <div className="grid-2">
              {ACADEMIC_GUARDRAILS.map((g) => {
                const checked = Boolean(enabledGuardrails[g.id]);
                return (
                  <label
                    key={g.id}
                    className="event-plan-card stack"
                    style={{
                      gap: 5,
                      cursor: 'pointer',
                      background: checked ? 'var(--c-canvas)' : 'var(--well)',
                      opacity: checked ? 1 : 0.68
                    }}
                  >
                    <div className="row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setEnabledGuardrails((prev) => ({ ...prev, [g.id]: e.target.checked }))}
                        />
                        <ShieldCheck size={13} style={{ color: 'var(--c-signal)' }} />
                        <span>{g.name}</span>
                      </span>
                      <span className="pill">{g.severity}</span>
                    </div>
                    <div className="mini" style={{ lineHeight: 1.55 }}>{g.description}</div>
                  </label>
                );
              })}
            </div>

            <div className="field">
              <label>Primary Course Standing Guardrail (editable) *</label>
              <input value={guardrailRule} onChange={(e) => setGuardrailRule(e.target.value)} />
            </div>

            <div className="card card-tight" style={{ background: 'var(--well)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BookOpen size={15} style={{ color: 'var(--c-signal)' }} />
                <div>
                  <strong style={{ fontSize: 13 }}>{courseCode ? `${courseCode}: ` : ''}{title}</strong>
                  <div className="mini">{institution} · {level} · {semester} · {creditUnits}</div>
                </div>
              </div>
              <span className="pill pill-sage">{validModules.length} modules · {assessments.filter((a) => a.prompt.trim()).length} quizzes</span>
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={`${institution} · ${validModules.length} modules ready`}
              finalActions={
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={submitting || !stage1Done || !stage2Done || !guardrailRule.trim()}
                  onClick={handleLaunch}
                >
                  <GraduationCap size={14} />
                  <span>{submitting ? 'Creating Courseware…' : 'Create University Courseware'}</span>
                  <ArrowRight size={13} />
                </button>
              }
            />
          </section>
        )}
      </LiquidChamberStage>
    </div>
  );
}
